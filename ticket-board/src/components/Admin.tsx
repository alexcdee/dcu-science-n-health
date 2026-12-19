"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { callApi } from "@/lib/api-client";

function useAdminAction() {
  const router = useRouter();
  const [error, setError] = useState("");

  const run = async (path: string, body: unknown) => {
    setError("");
    try {
      await callApi(path, body);
    } catch (caught) {
      setError((caught as Error).message);
    }
    router.refresh();
  };

  return { error, run };
}

export function AdminLogin() {
  const [password, setPassword] = useState("");
  const { error, run } = useAdminAction();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run("/admin/login", { password });
  };

  return (
    <form className="card mx-auto grid max-w-sm gap-4" onSubmit={submit}>
      <h1 className="text-2xl">Admin sign in</h1>
      <label className="grid gap-1 text-sm font-semibold">
        Password
        <input
          type="password"
          className="field font-normal"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary">
        Sign in
      </button>
    </form>
  );
}

export function AdminAction({ kind, id }: { kind: "cancelDeal" | "removeListing"; id: string }) {
  const { error, run } = useAdminAction();
  const label = kind === "cancelDeal" ? "Cancel deal" : "Remove listing";

  const go = () => {
    if (window.confirm(`${label}?`)) void run("/admin/action", { kind, id });
  };

  return (
    <span className="inline-flex items-center gap-2">
      {error && <span className="error">{error}</span>}
      <button type="button" className="btn btn-outline !py-1" onClick={go}>
        {label}
      </button>
    </span>
  );
}

export function AdminLogout() {
  const { error, run } = useAdminAction();
  return (
    <span className="inline-flex items-center gap-2">
      {error && (
        <span className="error" role="alert">
          Still signed in: {error}
        </span>
      )}
      <button type="button" className="btn btn-outline" onClick={() => run("/admin/logout", {})}>
        Sign out
      </button>
    </span>
  );
}
