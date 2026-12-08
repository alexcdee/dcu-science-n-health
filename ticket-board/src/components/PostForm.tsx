"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { callApi } from "@/lib/api-client";
import { CONTACT_MAX_LENGTH } from "@/lib/config";
import type { PostType } from "@/lib/posts-repo";
import { ConsentBox } from "./ConsentBox";
import { ExpiryWarning } from "./ExpiryWarning";
import { ManageLink } from "./ManageLink";
import { Turnstile } from "./Turnstile";

type Created = { token: string; expiresAt: string };

const CHOICES: { value: PostType; label: string }[] = [
  { value: "sell", label: "Selling" },
  { value: "buy", label: "Buying" },
];

export function PostForm() {
  const router = useRouter();
  const [type, setType] = useState<PostType | null>(null);
  const [contact, setContact] = useState("");
  const [consent, setConsent] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<Created | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      setCreated(await callApi<Created>("/posts", { type, contact, consent, turnstileToken }));
      setContact("");
      setConsent(false);
      setType(null);
      router.refresh();
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setTurnstileToken("");
      setAttempt((value) => value + 1);
      setBusy(false);
    }
  };

  if (created) {
    return (
      <div className="card grid gap-4">
        <ManageLink {...created} />
        <button type="button" className="btn btn-outline" onClick={() => setCreated(null)}>
          I have saved it
        </button>
      </div>
    );
  }

  return (
    <form className="card grid gap-4" onSubmit={submit}>
      <h2 className="text-xl">Add your post</h2>
      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="mb-1 text-sm font-semibold">I am</legend>
        {CHOICES.map((choice) => (
          <label
            key={choice.value}
            className="flex cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-navy/20 py-2.5 font-bold has-checked:border-navy has-checked:bg-blue-pale"
          >
            <input
              type="radio"
              name="type"
              value={choice.value}
              checked={type === choice.value}
              onChange={() => setType(choice.value)}
              required
            />
            {choice.label}
          </label>
        ))}
      </fieldset>

      <label className="grid gap-1 text-sm font-semibold">
        Email or phone number
        <input
          className="field font-normal"
          value={contact}
          onChange={(event) => setContact(event.target.value)}
          maxLength={CONTACT_MAX_LENGTH}
          required
        />
      </label>

      <ConsentBox checked={consent} onChange={setConsent}>
        I agree that my contact is stored and shown to people who ask to see it.
      </ConsentBox>
      <ExpiryWarning />
      <Turnstile key={attempt} onToken={setTurnstileToken} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy || !turnstileToken}>
        {busy ? "Posting…" : "Post"}
      </button>
    </form>
  );
}
