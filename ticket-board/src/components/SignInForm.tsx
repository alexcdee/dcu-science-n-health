"use client";

import { useState, type FormEvent } from "react";
import { callApi } from "@/lib/api-client";
import { ErrorLine, useCall } from "./useCall";
import { Turnstile } from "./Turnstile";

export function SignInForm({ next }: { next?: string }) {
  const { busy, error, run } = useCall();
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [sent, setSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await run(() => callApi("/signin", { email, next, turnstileToken: token }), false);
    if (result) setSent(true);
    setToken("");
    setAttempt((value) => value + 1);
  };

  if (sent) {
    return (
      <div className="card grid max-w-md gap-2">
        <h1 className="text-2xl">Check your email</h1>
        <p>
          If that address can receive email, a sign-in link is on its way. It works once. Check your
          spam folder if it does not arrive in a few minutes.
        </p>
      </div>
    );
  }

  return (
    <form className="card grid max-w-md gap-4" onSubmit={submit}>
      <h1 className="text-2xl">Sign in</h1>
      <p className="text-ink-soft">
        Use any email address. We send you a link, so there is no password to remember.
      </p>
      <label className="grid gap-1 text-sm font-semibold">
        Email address
        <input
          type="email"
          className="field font-normal"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </label>
      <Turnstile key={attempt} onToken={setToken} />
      <ErrorLine error={error} />
      <button type="submit" className="btn btn-primary" disabled={busy || !token}>
        {busy ? "Sending…" : "Email me a link"}
      </button>
    </form>
  );
}
