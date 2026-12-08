"use client";

import { useEffect, useRef, useState } from "react";
import { TURNSTILE_TEST_SITE_KEY } from "@/lib/config";
import { loadTurnstile } from "@/lib/turnstile-loader";

const SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ||
  (process.env.NODE_ENV === "production" ? "" : TURNSTILE_TEST_SITE_KEY);

/** Tokens work once. Change this component's `key` to get a fresh one. */
export function Turnstile({ onToken }: { onToken: (token: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onToken);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    callback.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!SITE_KEY) return;
    let cancelled = false;
    let remove = () => {};

    const fail = () => {
      callback.current("");
      setFailed(true);
    };

    loadTurnstile().then(
      (api) => {
        if (cancelled || !container.current) return;
        const widgetId = api.render(container.current, {
          sitekey: SITE_KEY,
          callback: (token: string) => {
            setFailed(false);
            callback.current(token);
          },
          "expired-callback": () => callback.current(""),
          "error-callback": fail,
        });
        remove = () => api.remove(widgetId);
      },
      () => {
        if (!cancelled) fail();
      },
    );

    return () => {
      cancelled = true;
      remove();
    };
  }, [attempt]);

  const retry = () => {
    setFailed(false);
    setAttempt((value) => value + 1);
  };

  return (
    <>
      <div ref={container} className="min-h-[65px]" />
      {!SITE_KEY && <p className="error">The human check is not set up yet.</p>}
      {failed && (
        <p className="error" role="alert">
          The human check did not work. Check your connection or ad blocker.{" "}
          <button type="button" className="font-bold underline" onClick={retry}>
            Try again
          </button>
        </p>
      )}
    </>
  );
}
