import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "./helpers/db";

const mocks = vi.hoisted(() => ({
  db: undefined as unknown,
  allow: vi.fn(),
  human: vi.fn(),
  ping: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getDb: () => mocks.db }));
vi.mock("@/lib/ratelimit", () => ({ allowRequest: mocks.allow, keepRedisAlive: mocks.ping }));
vi.mock("@/lib/turnstile", () => ({ verifyTurnstile: mocks.human }));

import * as login from "@/app/api/admin/login/route";
import * as logout from "@/app/api/admin/logout/route";
import * as adminDelete from "@/app/api/admin/delete/route";
import * as cron from "@/app/api/cron/expire/route";
import * as manage from "@/app/api/manage/[token]/route";
import * as interest from "@/app/api/posts/[id]/interest/route";
import * as reveal from "@/app/api/posts/[id]/reveal/route";
import * as posts from "@/app/api/posts/route";

const ORIGIN = "http://localhost:3000";

const request = (body: unknown, headers: Record<string, string> = {}, method = "POST") =>
  new Request(`${ORIGIN}/tickets/api`, {
    method,
    headers: { "content-type": "application/json", host: "localhost:3000", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const withId = (id: string) => ({ params: Promise.resolve({ id }) });
const withToken = (token: string) => ({ params: Promise.resolve({ token }) });

const validPost = {
  type: "sell",
  contact: "Seller@Example.com",
  consent: true,
  turnstileToken: "ok",
};
const validInterest = { contact: "087 123 4567", consent: true, turnstileToken: "ok" };

async function createPost(overrides: object = {}) {
  const response = await posts.POST(request({ ...validPost, ...overrides }));
  return (await response.json()).data as { id: string; token: string; expiresAt: string };
}

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
  mocks.db = db;
});
afterAll(async () => {
  await db.close();
});
beforeEach(async () => {
  await db.query("DELETE FROM posts");
  mocks.allow.mockReset().mockResolvedValue(true);
  mocks.human.mockReset().mockResolvedValue(true);
  mocks.ping.mockReset().mockResolvedValue(true);
  vi.stubEnv("ADMIN_PASSWORD", "test-admin-password");
  vi.stubEnv("SESSION_SECRET", "test-session-secret-0123456789");
  vi.stubEnv("CRON_SECRET", "test-cron-secret-0123456789");
});

describe("posting and listing", () => {
  it("returns a manage token once and stores only its hash", async () => {
    const { token } = await createPost();
    const { rows } = await db.query<{ manage_token_hash: string; contact: string }>(
      "SELECT * FROM posts",
    );
    expect(token).toHaveLength(43);
    expect(JSON.stringify(rows)).not.toContain(token);
    expect(rows[0].contact).toBe("seller@example.com");
  });

  it("lists posts without contacts", async () => {
    await createPost();
    const text = await (await posts.GET()).text();
    expect(text).toContain('"interestCount":0');
    expect(text.toLowerCase()).not.toContain("seller@example.com");
    expect(text).not.toContain("contact");
  });

  it.each([
    [{ consent: false }],
    [{ type: "swap" }],
    [{ contact: "nonsense" }],
    [{ contact: 5 }],
    [{ turnstileToken: undefined }],
  ])("rejects %j", async (override) => {
    const response = await posts.POST(request({ ...validPost, ...override }));
    expect(response.status).toBe(400);
  });

  it("rejects bad JSON, other content types and huge bodies", async () => {
    expect((await posts.POST(request("{"))).status).toBe(400);
    expect((await posts.POST(request(validPost, { "content-type": "text/plain" }))).status).toBe(
      415,
    );
    expect((await posts.POST(request("x".repeat(20_000)))).status).toBe(413);
  });

  it("applies the rate limit before the CAPTCHA", async () => {
    mocks.allow.mockResolvedValue(false);
    expect((await posts.POST(request(validPost))).status).toBe(429);
    expect(mocks.human).not.toHaveBeenCalled();
  });

  it("rejects a failed CAPTCHA", async () => {
    mocks.human.mockResolvedValue(false);
    expect((await posts.POST(request(validPost))).status).toBe(403);
  });

  it("hides internal errors", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.db = { query: () => Promise.reject(new Error("password=hunter2")) };
    const response = await posts.GET();
    mocks.db = db;
    spy.mockRestore();
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("hunter2");
  });
});

describe("reveal", () => {
  it("returns one contact after the CAPTCHA", async () => {
    const { id } = await createPost();
    const response = await reveal.POST(request({ turnstileToken: "ok" }), withId(id));
    expect((await response.json()).data.contact).toBe("seller@example.com");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("needs the CAPTCHA, the rate limit and a real post", async () => {
    const { id } = await createPost();
    const body = { turnstileToken: "ok" };
    expect((await reveal.POST(request(body), withId("not-a-uuid"))).status).toBe(404);
    expect(
      (await reveal.POST(request(body), withId("00000000-0000-4000-8000-000000000000"))).status,
    ).toBe(404);
    mocks.human.mockResolvedValue(false);
    expect((await reveal.POST(request(body), withId(id))).status).toBe(403);
    mocks.allow.mockResolvedValue(false);
    expect((await reveal.POST(request(body), withId(id))).status).toBe(429);
  });
});

describe("interest", () => {
  it("counts a contact once and answers a repeat the same way", async () => {
    const { id } = await createPost();
    const first = await interest.POST(request(validInterest), withId(id));
    const second = await interest.POST(
      request({ ...validInterest, contact: "+353871234567" }),
      withId(id),
    );
    expect(await first.text()).toBe(await second.text());
    expect((await (await posts.GET()).json()).data[0].interestCount).toBe(1);
  });

  it("rejects buying posts, bad input and limited or failed checks", async () => {
    const { id } = await createPost({ type: "buy" });
    expect((await interest.POST(request(validInterest), withId(id))).status).toBe(404);
    expect((await interest.POST(request(validInterest), withId("x"))).status).toBe(404);
    expect(
      (await interest.POST(request({ ...validInterest, consent: false }), withId(id))).status,
    ).toBe(400);
    mocks.human.mockResolvedValue(false);
    expect((await interest.POST(request(validInterest), withId(id))).status).toBe(403);
    mocks.allow.mockResolvedValue(false);
    expect((await interest.POST(request(validInterest), withId(id))).status).toBe(429);
  });
});

describe("manage", () => {
  const remove = (token: string) =>
    manage.DELETE(request({}, {}, "DELETE"), withToken(token));

  it("deletes the post with the right token only", async () => {
    const { token } = await createPost();
    expect((await remove("short")).status).toBe(404);
    expect((await remove("A".repeat(43))).status).toBe(404);
    expect((await remove(token)).status).toBe(200);
    expect((await remove(token)).status).toBe(404);
  });

  it("is rate limited", async () => {
    mocks.allow.mockResolvedValue(false);
    expect((await remove("A".repeat(43))).status).toBe(429);
  });
});

describe("admin", () => {
  const sameOrigin = { origin: ORIGIN };

  async function signIn() {
    const response = await login.POST(
      request({ password: "test-admin-password" }, sameOrigin),
    );
    return response.headers.get("set-cookie") ?? "";
  }

  it("sets a locked-down cookie for the right password", async () => {
    const cookie = await signIn();
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/tickets");
  });

  it("rejects wrong passwords, foreign origins and too many tries", async () => {
    expect((await login.POST(request({ password: "no" }, sameOrigin))).status).toBe(401);
    expect((await login.POST(request({}, sameOrigin))).status).toBe(400);
    expect(
      (await login.POST(request({ password: "no" }, { origin: "https://evil.example" }))).status,
    ).toBe(403);
    expect((await login.POST(request({ password: "no" }))).status).toBe(403);
    mocks.allow.mockResolvedValue(false);
    expect((await login.POST(request({ password: "no" }, sameOrigin))).status).toBe(429);
  });

  it("caps login attempts across all addresses", async () => {
    mocks.allow.mockImplementation(async (bucket: string) => bucket !== "loginTotal");
    const response = await login.POST(request({ password: "no" }, sameOrigin));
    expect(response.status).toBe(429);
    expect(mocks.allow).toHaveBeenCalledWith("loginTotal", "everyone");
  });

  it("refuses to hash addresses in production without a secret", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SESSION_SECRET", "");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await posts.POST(request(validPost));
    spy.mockRestore();
    vi.unstubAllEnvs();
    expect(response.status).toBe(503);
  });

  it("deletes only with a valid session", async () => {
    const { id } = await createPost();
    const body = { kind: "post", id };
    expect((await adminDelete.POST(request(body, sameOrigin))).status).toBe(401);
    const cookie = (await signIn()).split(";")[0];
    const headers = { ...sameOrigin, cookie: `other=1; ${cookie}` };
    expect((await adminDelete.POST(request({ kind: "x", id }, headers))).status).toBe(400);
    expect((await adminDelete.POST(request(body, headers))).status).toBe(200);
    expect((await adminDelete.POST(request(body, headers))).status).toBe(404);
    expect((await adminDelete.POST(request({ kind: "interest", id }, headers))).status).toBe(404);
    expect((await adminDelete.POST(request(body, { cookie }))).status).toBe(403);
    mocks.allow.mockResolvedValue(false);
    expect((await adminDelete.POST(request(body, headers))).status).toBe(429);
  });

  it("clears the cookie on logout", async () => {
    const response = await logout.POST(request({}, sameOrigin));
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await logout.POST(request({}))).status).toBe(403);
  });
});

describe("expiry cron", () => {
  const run = (authorization?: string) =>
    cron.GET(
      new Request(`${ORIGIN}/tickets/api/cron/expire`, {
        headers: authorization ? { authorization } : {},
      }),
    );

  it("requires the cron secret", async () => {
    expect((await run()).status).toBe(401);
    expect((await run("Bearer wrong")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await run("Bearer ")).status).toBe(401);
  });

  it("deletes expired posts and pings Redis", async () => {
    await createPost();
    await db.query("UPDATE posts SET expires_at = now() - interval '1 minute'");
    const response = await run("Bearer test-cron-secret-0123456789");
    expect((await response.json()).data).toEqual({ deleted: 1, redis: true });
  });
});
