"use client";

import { useState } from "react";
import { callApi } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { ErrorLine, useCall } from "./useCall";

type Outcome = { decided: true } | { decided: false; by: string | null; at: string | null };

export function DecideForm(props: {
  token: string;
  decision: "verified" | "rejected";
  members: string[];
  signedInAs: string | null;
}) {
  const { busy, error, run } = useCall();
  const [by, setBy] = useState(props.signedInAs ?? "");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const verb = props.decision === "verified" ? "Accept" : "Reject";

  if (outcome) {
    return (
      <p className="card">
        {outcome.decided
          ? `Done. The listing is now ${props.decision === "verified" ? "verified" : "rejected"}.`
          : `Already handled by ${outcome.by ?? "someone"}${outcome.at ? ` at ${formatDateTime(outcome.at)}` : ""}.`}
      </p>
    );
  }
  return (
    <div className="grid gap-3">
      {!props.signedInAs && (
        <label className="grid gap-1 text-sm font-semibold">
          Who are you?
          <select className="field font-normal" value={by} onChange={(event) => setBy(event.target.value)}>
            <option value="">Choose your email</option>
            {props.members.map((member) => (
              <option key={member}>{member}</option>
            ))}
          </select>
        </label>
      )}
      <ErrorLine error={error} />
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || !by}
        onClick={async () => {
          const result = await run(() => callApi<Outcome>("/decide", { token: props.token, by }), false);
          if (result) setOutcome(result);
        }}
      >
        {verb} this listing
      </button>
    </div>
  );
}
