"use client";

import { callApi } from "@/lib/api-client";
import { ErrorLine, useCall } from "./useCall";

export function CommitteeRemove({ ticketId }: { ticketId: string }) {
  const { busy, error, run } = useCall();
  const remove = () => {
    if (!window.confirm("Remove this listing? Any open deal on it will be cancelled.")) return;
    void run(() => callApi("/committee/remove", { ticketId }));
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn btn-outline !py-1" disabled={busy} onClick={remove}>
        Remove
      </button>
      <ErrorLine error={error} />
    </div>
  );
}
