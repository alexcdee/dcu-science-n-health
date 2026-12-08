"use client";

import Link from "next/link";
import { useState } from "react";
import { callApi } from "@/lib/api-client";

export function DeletePost({ token }: { token: string }) {
  const [confirming, setConfirming] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [error, setError] = useState("");

  const remove = async () => {
    setError("");
    try {
      await callApi(`/manage/${token}`, {}, "DELETE");
      setDeleted(true);
    } catch (caught) {
      setError((caught as Error).message);
    }
  };

  if (deleted) {
    return (
      <p className="warning" role="status">
        Your post and its interested list are deleted. <Link href="/">Back to the board</Link>
      </p>
    );
  }

  return (
    <div className="grid gap-3">
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {confirming ? (
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn btn-primary" onClick={remove}>
            Yes, delete it for good
          </button>
          <button type="button" className="btn btn-outline" onClick={() => setConfirming(false)}>
            Keep it
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn-outline" onClick={() => setConfirming(true)}>
          Delete my post
        </button>
      )}
    </div>
  );
}
