"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { callApi } from "@/lib/api-client";
import { MAX_NAME_LENGTH } from "@/lib/config";
import { Turnstile } from "./Turnstile";
import { ErrorLine, useCall } from "./useCall";

export function RequestTicket({ ticketId, defaultName }: { ticketId: string; defaultName: string }) {
  const router = useRouter();
  const { busy, error, run } = useCall();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(defaultName);
  const [token, setToken] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const deal = await run(
      () => callApi<{ dealId: string }>(`/tickets/${ticketId}/request`, { name, turnstileToken: token }),
      false,
    );
    if (deal) router.push(`/deal/${deal.dealId}`);
  };

  if (!open) {
    return (
      <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
        Request this ticket
      </button>
    );
  }
  return (
    <form className="grid gap-3" onSubmit={submit}>
      <label className="grid gap-1 text-sm font-semibold">
        Your name (shown to the seller)
        <input
          className="field font-normal"
          value={name}
          maxLength={MAX_NAME_LENGTH}
          onChange={(event) => setName(event.target.value)}
          required
        />
      </label>
      <Turnstile onToken={setToken} />
      <ErrorLine error={error} />
      <button type="submit" className="btn btn-primary" disabled={busy || !token}>
        {busy ? "Opening chat…" : "Open a private chat with the seller"}
      </button>
    </form>
  );
}
