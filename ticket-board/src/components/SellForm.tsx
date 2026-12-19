"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { callApi } from "@/lib/api-client";
import { MAX_NAME_LENGTH } from "@/lib/config";
import { ConsentBox } from "./ConsentBox";
import { Turnstile } from "./Turnstile";
import { ErrorLine, useCall } from "./useCall";

const empty = { yourName: "", event: "", eventDate: "", holderName: "", holderEmail: "", faceValue: "", askingPrice: "" };

export function SellForm({ defaultName }: { defaultName: string }) {
  const router = useRouter();
  const { busy, error, run } = useCall();
  const [form, setForm] = useState({ ...empty, yourName: defaultName });
  const [consent, setConsent] = useState(false);
  const [token, setToken] = useState("");
  const [attempt, setAttempt] = useState(0);

  const field = (name: keyof typeof empty, label: string, props: object = {}) => (
    <label className="grid gap-1 text-sm font-semibold">
      {label}
      <input
        className="field font-normal"
        value={form[name]}
        onChange={(event) => setForm({ ...form, [name]: event.target.value })}
        required
        {...props}
      />
    </label>
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const created = await run(
      () => callApi<{ id: string }>("/listings", { ...form, consent, turnstileToken: token }),
      false,
    );
    setToken("");
    setAttempt((value) => value + 1);
    if (created) router.push("/my?listed=1");
  };

  return (
    <form className="card grid max-w-xl gap-4" onSubmit={submit}>
      <h1 className="text-2xl">List a ticket</h1>
      <p className="text-ink-soft">
        The committee checks every listing against the master ticket list before it is shown. Do not
        upload the ticket itself or its QR code.
      </p>
      {field("yourName", "Your name", { maxLength: MAX_NAME_LENGTH, autoComplete: "name" })}
      {field("event", "Event", { maxLength: 120 })}
      {field("eventDate", "Event date", { type: "date" })}
      {field("holderName", "Name the ticket was bought under", { maxLength: MAX_NAME_LENGTH })}
      {field("holderEmail", "Email the ticket was bought under", { type: "email" })}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("faceValue", "Face value (€)", { inputMode: "decimal", placeholder: "25.00" })}
        {field("askingPrice", "Your price (€)", { inputMode: "decimal", placeholder: "25.00" })}
      </div>
      <ConsentBox checked={consent} onChange={setConsent}>
        I agree that these details are stored, shown to the committee, and copied to their Google Sheet.
      </ConsentBox>
      <Turnstile key={attempt} onToken={setToken} />
      <ErrorLine error={error} />
      <button type="submit" className="btn btn-primary" disabled={busy || !token}>
        {busy ? "Listing…" : "List ticket"}
      </button>
    </form>
  );
}
