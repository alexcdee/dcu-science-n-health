import { afterEach, describe, expect, it, vi } from "vitest";
import { createSession, isAdminConfigured, isValidSession, passwordMatches } from "@/lib/admin-session";
import { createManageToken, hashToken, isTokenShape, safeEqual } from "@/lib/tokens";
import { verifyTurnstile } from "@/lib/turnstile";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("tokens", () => {
  it("makes unique 32-byte tokens and hashes them", () => {
    const token = createManageToken();
    expect(isTokenShape(token)).toBe(true);
    expect(createManageToken()).not.toBe(token);
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(isTokenShape("../etc")).toBe(false);
  });

  it("compares strings safely", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("admin session", () => {
  const configure = () => {
    vi.stubEnv("ADMIN_PASSWORD", "test-admin-password");
    vi.stubEnv("SESSION_SECRET", "test-session-secret-0123456789");
  };

  it("is disabled until both secrets are set", () => {
    vi.stubEnv("ADMIN_PASSWORD", "");
    expect(isAdminConfigured()).toBe(false);
    expect(passwordMatches("")).toBe(false);
    expect(isValidSession("1.abc")).toBe(false);
  });

  it("accepts the right password and a fresh session only", () => {
    configure();
    expect(passwordMatches("test-admin-password")).toBe(true);
    expect(passwordMatches("nope")).toBe(false);
    const session = createSession(1_000);
    expect(isValidSession(session, 2_000)).toBe(true);
    expect(isValidSession(session, 1_000 + 9 * 3_600_000)).toBe(false);
    expect(isValidSession(`9${session}`, 2_000)).toBe(false);
    expect(isValidSession(undefined)).toBe(false);
  });

  it("ends sessions when the password changes", () => {
    configure();
    const session = createSession();
    vi.stubEnv("ADMIN_PASSWORD", "another-password");
    expect(isValidSession(session)).toBe(false);
  });
});

describe("verifyTurnstile", () => {
  const respond = (body: unknown) => vi.fn().mockResolvedValue(Response.json(body));

  it("passes the secret and token to siteverify", async () => {
    const fetchMock = respond({ success: true });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    expect(await verifyTurnstile("token", "1.2.3.4")).toBe(true);
    const body = fetchMock.mock.calls[0][1].body as URLSearchParams;
    expect(body.get("secret")).toBe("secret");
    expect(body.get("response")).toBe("token");
    expect(body.get("remoteip")).toBe("1.2.3.4");
  });

  it("fails on rejection, network error or an empty token", async () => {
    vi.stubGlobal("fetch", respond({ success: false }));
    expect(await verifyTurnstile("token")).toBe(false);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await verifyTurnstile("token")).toBe(false);
    expect(await verifyTurnstile("")).toBe(false);
  });

  it("refuses everything in production without a secret", async () => {
    const fetchMock = respond({ success: true });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect(await verifyTurnstile("token")).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
