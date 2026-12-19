import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const limit = vi.fn();
const ping = vi.fn();
vi.mock("@upstash/redis", () => ({
  Redis: class {
    ping = ping;
  },
}));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow = () => ({});
    limit = limit;
  },
}));

const load = async () => {
  vi.resetModules();
  return import("@/lib/ratelimit");
};
const useUpstash = () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
};

beforeEach(() => {
  limit.mockReset();
  ping.mockReset();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("KV_REST_API_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("allowRequest", () => {
  it("limits in memory during local development", async () => {
    const { allowRequest, LIMITS } = await load();
    for (let i = 0; i < LIMITS.listing.max; i++) {
      expect(await allowRequest("listing", "ip")).toBe(true);
    }
    expect(await allowRequest("listing", "ip")).toBe(false);
    expect(await allowRequest("listing", "other-ip")).toBe(true);
  });

  it("refuses in production without Upstash", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { allowRequest } = await load();
    expect(await allowRequest("listing", "ip")).toBe(false);
  });

  it("follows Upstash, refusing on timeout or error", async () => {
    useUpstash();
    const { allowRequest } = await load();
    limit.mockResolvedValueOnce({ success: true });
    expect(await allowRequest("action", "ip")).toBe(true);
    limit.mockResolvedValueOnce({ success: true, reason: "timeout" });
    expect(await allowRequest("action", "ip")).toBe(false);
    limit.mockRejectedValueOnce(new Error("down"));
    expect(await allowRequest("action", "ip")).toBe(false);
  });

  it("pings Redis only when configured", async () => {
    expect(await (await load()).keepRedisAlive()).toBe(false);
    useUpstash();
    ping.mockResolvedValueOnce("PONG");
    expect(await (await load()).keepRedisAlive()).toBe(true);
    ping.mockRejectedValueOnce(new Error("down"));
    expect(await (await load()).keepRedisAlive()).toBe(false);
  });
});
