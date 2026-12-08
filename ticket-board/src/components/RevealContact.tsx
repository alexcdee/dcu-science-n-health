"use client";

import { useState } from "react";
import { callApi } from "@/lib/api-client";
import { Turnstile } from "./Turnstile";

export function RevealContact({ postId }: { postId: string }) {
  const [open, setOpen] = useState(false);
  const [contact, setContact] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const reveal = async (turnstileToken: string) => {
    if (!turnstileToken) return;
    setError("");
    try {
      const data = await callApi<{ contact: string }>(`/posts/${postId}/reveal`, {
        turnstileToken,
      });
      setContact(data.contact);
    } catch (caught) {
      setError((caught as Error).message);
    }
  };

  const retry = () => {
    setError("");
    setAttempt((value) => value + 1);
  };

  if (contact) {
    const href = contact.includes("@") ? `mailto:${contact}` : `tel:${contact}`;
    return (
      <p className="font-bold break-all">
        <a href={href}>{contact}</a>
      </p>
    );
  }

  if (!open) {
    return (
      <button type="button" className="btn btn-outline" onClick={() => setOpen(true)}>
        Show contact
      </button>
    );
  }

  return (
    <div className="grid gap-2">
      <Turnstile key={attempt} onToken={reveal} />
      {error && (
        <>
          <p className="error" role="alert">
            {error}
          </p>
          <button type="button" className="btn btn-outline" onClick={retry}>
            Try again
          </button>
        </>
      )}
    </div>
  );
}
