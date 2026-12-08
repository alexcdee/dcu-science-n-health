import { afterEach, describe, expect, it, vi } from "vitest";
import { callApi } from "@/lib/api-client";
import { formatDateTime, timeLeft } from "@/lib/format";

afterEach(() => vi.unstubAllGlobals());

describe("formatting", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");

  it("shows Irish local time", () => {
    expect(formatDateTime("2026-07-01T12:00:00Z")).toContain("13:00");
  });

  it.each([
    ["2026-12-11T12:00:00Z", "3d 0h left"],
    ["2026-12-08T14:30:00Z", "2h 30m left"],
    ["2026-12-08T12:05:00Z", "5m left"],
    ["2026-12-01T12:00:00Z", "0m left"],
  ])("counts down to %s", (expiresAt, label) => {
    expect(timeLeft(expiresAt, now)).toBe(label);
  });
});

describe("callApi", () => {
  const respond = (body: unknown) =>
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body)));

  it("calls under the base path and returns the data", async () => {
    respond({ success: true, data: { a: 1 }, error: null });
    expect(await callApi("/posts", {})).toEqual({ a: 1 });
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("/tickets/api/posts");
  });

  it("surfaces server and network errors as messages", async () => {
    respond({ success: false, data: null, error: "Nope" });
    await expect(callApi("/posts", {})).rejects.toThrow("Nope");
    respond({ success: false, data: null, error: null });
    await expect(callApi("/posts", {})).rejects.toThrow("Something went wrong");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(callApi("/posts", {})).rejects.toThrow("Could not reach");
  });
});
