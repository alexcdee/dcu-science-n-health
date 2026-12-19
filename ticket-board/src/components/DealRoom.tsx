"use client";

import type { TokenRequest } from "@ably/pubsub-device";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { callApi, getApi } from "@/lib/api-client";
import { MESSAGE_MAX_LENGTH } from "@/lib/config";
import type { Action, Role } from "@/lib/deal-machine";
import { formatDateTime } from "@/lib/format";
import type { ChatMessage } from "@/lib/chat-repo";
import { ErrorLine, useCall } from "./useCall";

const POLL_MS = 5000;
const ABLY_RESYNC_MS = 30_000;

const ACTION_LABEL: Record<Action, string> = {
  accept: "Accept request (reserves it for 48 hours)",
  agree: "Agree to sale",
  paid: "I've paid",
  received: "I received payment and sent the ticket",
  got: "Got the ticket",
  cancel: "Cancel deal",
};

export function DealActions({ dealId, actions }: { dealId: string; actions: Action[] }) {
  const { busy, error, run } = useCall();
  const press = (action: Action) => {
    if (action === "cancel" && !window.confirm("Cancel this deal?")) return;
    void run(() => callApi(`/deals/${dealId}/action`, { action }));
  };
  if (actions.length === 0) return null;
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-3">
        {actions.map((action) => (
          <button
            key={action}
            type="button"
            className={action === "cancel" ? "btn btn-outline" : "btn btn-primary"}
            disabled={busy}
            onClick={() => press(action)}
          >
            {ACTION_LABEL[action]}
          </button>
        ))}
      </div>
      <ErrorLine error={error} />
    </div>
  );
}

const merge = (current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] => {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
};

export function Chat(props: { dealId: string; role: Role; initial: ChatMessage[]; open: boolean }) {
  const { dealId, role, open } = props;
  const router = useRouter();
  const [messages, setMessages] = useState(props.initial);
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const { busy, error, run } = useCall();
  const last = useRef("");
  const statusSeen = useRef<string | null>(null);

  useEffect(() => {
    last.current = messages.at(-1)?.createdAt ?? "";
  }, [messages]);

  const sync = useCallback(async () => {
    try {
      const query = last.current ? `?since=${encodeURIComponent(last.current)}` : "";
      const data = await getApi<{ messages: ChatMessage[]; status: string }>(`/deals/${dealId}/messages${query}`);
      setMessages((current) => merge(current, data.messages));
      // A change of status on the other side: reload the buttons.
      if (statusSeen.current !== null && statusSeen.current !== data.status) router.refresh();
      statusSeen.current = data.status;
    } catch {
      /* the next tick tries again */
    }
  }, [dealId, router]);

  useEffect(() => {
    if (!open) return;
    let timer = setInterval(sync, POLL_MS);
    let close = () => {};
    let cancelled = false;
    void sync();

    (async () => {
      try {
        const first = await getApi<{ mode: "ably" | "poll" }>(`/deals/${dealId}/ably-token`);
        if (first.mode !== "ably" || cancelled) return;
        const { createClient } = await import("@ably/pubsub-device");
        const client = createClient({
          authCallback: (_params, callback) => {
            getApi<{ tokenRequest: TokenRequest }>(`/deals/${dealId}/ably-token`).then(
              (data) => callback(null, data.tokenRequest),
              () => callback("Could not get a chat token", null),
            );
          },
        });
        const channel = client.channels.get(`deal:${dealId}`);
        await channel.subscribe("message", (message) => {
          setMessages((current) => merge(current, [message.data as ChatMessage]));
        });
        // Live messages arrive over Ably, so the poll only needs to catch up now and then.
        clearInterval(timer);
        timer = setInterval(sync, ABLY_RESYNC_MS);
        close = () => client.close();
        if (cancelled) close();
      } catch {
        /* stay on polling */
      }
    })();

    return () => {
      cancelled = true;
      clearInterval(timer);
      close();
    };
  }, [dealId, open, sync]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const sent = await run(() => callApi<{ message: ChatMessage }>(`/deals/${dealId}/messages`, { body: text }), false);
    if (sent) {
      setText("");
      setMessages((current) => merge(current, [sent.message]));
    }
  };

  const report = (messageId: string) => {
    if (!window.confirm("Report this message to the committee? They will be able to read this chat.")) return;
    void run(async () => {
      await callApi(`/deals/${dealId}/report`, { messageId });
      setStatus("Reported. The committee will look at this deal.");
    }, false);
  };

  return (
    <section className="card grid gap-3" aria-label="Chat">
      <h2 className="text-xl">Chat</h2>
      <ul className="grid max-h-96 gap-2 overflow-y-auto" aria-live="polite">
        {messages.length === 0 && <li className="text-ink-soft">No messages yet.</li>}
        {messages.map((message) => (
          <li
            key={message.id}
            className={`rounded-xl px-3 py-2 ${message.role === role ? "ml-8 bg-blue-pale" : "mr-8 bg-navy/5"}`}
          >
            {/* Plain text only: React escapes it, and whitespace is kept. */}
            <p className="whitespace-pre-wrap break-words">{message.body}</p>
            <p className="mt-1 flex items-center justify-between gap-3 text-xs text-ink-soft">
              <span>
                {message.role === role ? "You" : "Them"} · {formatDateTime(message.createdAt)}
              </span>
              {message.reported ? (
                <span>Reported</span>
              ) : (
                <button type="button" className="underline" onClick={() => report(message.id)}>
                  Report
                </button>
              )}
            </p>
          </li>
        ))}
      </ul>
      {status && <p role="status">{status}</p>}
      <ErrorLine error={error} />
      {open ? (
        <form className="grid gap-2" onSubmit={send}>
          <textarea
            className="field"
            rows={3}
            maxLength={MESSAGE_MAX_LENGTH}
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-label="Your message"
            required
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-ink-soft">
              {text.length}/{MESSAGE_MAX_LENGTH}
            </span>
            <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()}>
              Send
            </button>
          </div>
        </form>
      ) : (
        <p className="text-ink-soft">This deal is closed, so chat has stopped.</p>
      )}
    </section>
  );
}
