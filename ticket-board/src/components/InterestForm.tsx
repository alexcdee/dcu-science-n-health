"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { callApi } from "@/lib/api-client";
import { CONTACT_MAX_LENGTH } from "@/lib/config";
import { ConsentBox } from "./ConsentBox";
import { Turnstile } from "./Turnstile";

export function InterestForm({ postId }: { postId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [contact, setContact] = useState("");
  const [consent, setConsent] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await callApi(`/posts/${postId}/interest`, { contact, consent, turnstileToken });
      setDone(true);
      router.refresh();
    } catch (caught) {
      setError((caught as Error).message);
      setTurnstileToken("");
      setAttempt((value) => value + 1);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <p className="warning" role="status">
        Done. The seller can now see your contact.
      </p>
    );
  }

  if (!open) {
    return (
      <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
        I&apos;m interested
      </button>
    );
  }

  return (
    <form className="grid gap-3 border-t border-navy/10 pt-3" onSubmit={submit}>
      <label className="grid gap-1 text-sm font-semibold">
        Your email or phone number
        <input
          className="field font-normal"
          value={contact}
          onChange={(event) => setContact(event.target.value)}
          maxLength={CONTACT_MAX_LENGTH}
          required
        />
      </label>
      <ConsentBox checked={consent} onChange={setConsent}>
        I agree that my contact is stored and shown to this seller and the board admin.
      </ConsentBox>
      <Turnstile key={attempt} onToken={setTurnstileToken} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy || !turnstileToken}>
        {busy ? "Sending…" : "Send to seller"}
      </button>
    </form>
  );
}
