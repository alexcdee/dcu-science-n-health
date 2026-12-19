"use client";

import { callApi } from "@/lib/api-client";
import { ErrorLine, useCall } from "./useCall";

export function CommitteeButtons({ ticketId }: { ticketId: string }) {
  const { busy, error, run } = useCall();
  const decide = (decision: "verified" | "rejected") =>
    run(() => callApi("/committee/decide", { ticketId, decision }));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn btn-primary !py-1" disabled={busy} onClick={() => decide("verified")}>
        Verify
      </button>
      <button type="button" className="btn btn-outline !py-1" disabled={busy} onClick={() => decide("rejected")}>
        Reject
      </button>
      <ErrorLine error={error} />
    </div>
  );
}
