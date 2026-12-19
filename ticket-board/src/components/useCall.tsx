"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Runs one API call, tracks busy/error, and refreshes the page data when it works. */
export function useCall() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async <T,>(call: () => Promise<T>, refresh = true): Promise<T | undefined> => {
    setBusy(true);
    setError("");
    try {
      const result = await call();
      if (refresh) router.refresh();
      return result;
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

export function ErrorLine({ error }: { error: string }) {
  return error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : null;
}
