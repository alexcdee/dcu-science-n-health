"use client";

import { useState } from "react";
import { BASE_PATH } from "@/lib/config";
import { formatDateTime } from "@/lib/format";

export function ManageLink({ token, expiresAt }: { token: string; expiresAt: string }) {
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}${BASE_PATH}/manage/${token}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="grid gap-3" role="status">
      <h2 className="text-xl">Posted. Save this private link now.</h2>
      <p className="text-sm text-ink-soft">
        It is shown only once. It is the only way to see who is interested or to delete your post.
        Anyone who has it can do the same, so keep it to yourself.
      </p>
      <input
        className="field text-sm"
        aria-label="Your private manage link"
        readOnly
        value={url}
        onFocus={(event) => event.target.select()}
      />
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" onClick={copy}>
          {copied ? "Copied" : "Copy link"}
        </button>
        <a href={url} target="_blank" rel="noreferrer" className="btn btn-outline">
          Open it
        </a>
      </div>
      <p className="warning">
        <strong>Your post expires {formatDateTime(expiresAt)}.</strong> It is then deleted with the
        list of interested buyers, so save any contacts you need before that.
      </p>
    </div>
  );
}
