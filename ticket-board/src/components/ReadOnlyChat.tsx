import type { ChatMessage } from "@/lib/chat-repo";
import { formatDateTime } from "@/lib/format";

/** Committee view of a reported deal: text only, nothing to send. */
export function ReadOnlyChat({ messages }: { messages: ChatMessage[] }) {
  return (
    <section className="card grid gap-2">
      <h2 className="text-xl">Reported chat</h2>
      {messages.map((message) => (
        <p key={message.id} className="whitespace-pre-wrap break-words">
          <strong>{message.role}</strong> · {formatDateTime(message.createdAt)}
          {message.reported ? " · reported" : ""}: {message.body}
        </p>
      ))}
    </section>
  );
}
