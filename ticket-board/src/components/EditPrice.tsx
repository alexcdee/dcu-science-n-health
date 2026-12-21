"use client";

import { useState, type FormEvent } from "react";
import { callApi } from "@/lib/api-client";
import { ErrorLine, useCall } from "./useCall";

export function EditPrice({ ticketId, currentCents }: { ticketId: string; currentCents: number }) {
  const { busy, error, run } = useCall();
  const [price, setPrice] = useState((currentCents / 100).toFixed(2));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(() => callApi(`/listings/${ticketId}/price`, { askingPrice: price }));
  };
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={submit}>
      <label className="text-sm font-semibold" htmlFor={`price-${ticketId}`}>
        Price (€)
      </label>
      <input
        id={`price-${ticketId}`}
        className="field !w-28 !py-1"
        inputMode="decimal"
        value={price}
        onChange={(event) => setPrice(event.target.value)}
        required
      />
      <button type="submit" className="btn btn-outline !py-1" disabled={busy}>
        Update
      </button>
      <ErrorLine error={error} />
    </form>
  );
}
