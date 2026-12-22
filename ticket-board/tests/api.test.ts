import type { PGlite } from "@electric-sql/pglite";
import type { Db } from "@/lib/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "./helpers/db";
import { addUser } from "./helpers/seed";

const mocks = vi.hoisted(() => ({
  db: undefined as unknown,
  user: null as null | { id: string; email: string },
  tasks: [] as Promise<unknown>[],
  allow: vi.fn(async (_bucket?: string) => true),
  human: vi.fn(async () => true),
  signIn: vi.fn(async () => undefined),
  email: vi.fn(async () => true),
}));
vi.mock("@/lib/db", () => ({ getDb: () => mocks.db }));
vi.mock("@/lib/ratelimit", () => ({ allowRequest: mocks.allow, keepRedisAlive: async () => false }));
vi.mock("@/lib/turnstile", () => ({ verifyTurnstile: mocks.human }));
vi.mock("@/lib/email", () => ({ sendEmailQuietly: mocks.email, sendEmail: mocks.email }));
vi.mock("@/lib/background", () => ({
  background: (task: () => Promise<unknown>) => void mocks.tasks.push(task().catch(() => undefined)),
}));
vi.mock("@/auth", () => ({
  auth: async () => (mocks.user ? { user: mocks.user } : null),
  signIn: mocks.signIn,
  handlers: { GET: vi.fn(), POST: vi.fn(async () => new Response("ok")) },
}));

import * as nextauth from "@/app/api/auth/[...nextauth]/route";
import * as adminAction from "@/app/api/admin/action/route";
import * as committeeDecide from "@/app/api/committee/decide/route";
import * as committeeRemove from "@/app/api/committee/remove/route";
import { buildRow } from "@/lib/sheet";
import { listActive } from "@/lib/committee-repo";
import * as priceRoute from "@/app/api/listings/[id]/price/route";
import * as exportCsv from "@/app/api/committee/export/route";
import * as cron from "@/app/api/cron/expire/route";
import * as action from "@/app/api/deals/[id]/action/route";
import * as ablyToken from "@/app/api/deals/[id]/ably-token/route";
import * as messages from "@/app/api/deals/[id]/messages/route";
import * as report from "@/app/api/deals/[id]/report/route";
import * as decide from "@/app/api/decide/route";
import * as listings from "@/app/api/listings/route";
import * as signin from "@/app/api/signin/route";
import * as publicList from "@/app/api/tickets/route";
import * as requestRoute from "@/app/api/tickets/[id]/request/route";
import { createSession } from "@/lib/admin-session";
import { createDecisionToken } from "@/lib/decision-token";

const ORIGIN = "http://localhost:3000";
const request = (body?: unknown, headers: Record<string, string> = {}, method = "POST", url = `${ORIGIN}/tickets/api/x`) =>
  new Request(url, {
    method,
    headers: { "content-type": "application/json", host: "localhost:3000", origin: ORIGIN, ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const json = async (response: Response) => (await response.json()) as { success: boolean; data: any; error: string | null };
const flush = async () => {
  await Promise.all(mocks.tasks.splice(0));
};

const listing = {
  yourName: "Sally Seller", event: "Science Ball", eventDate: "2099-05-01", holderName: "Holder",
  holderEmail: "holder@example.com", askingPrice: "25", consent: true, turnstileToken: "ok",
};

let pg: PGlite;
let seller: { id: string; email: string };
let buyer: { id: string; email: string };
let committee: { id: string; email: string };
let stranger: { id: string; email: string };

beforeAll(async () => {
  pg = await createTestDb();
  mocks.db = pg;
});
afterAll(() => pg.close());
beforeEach(async () => {
  await pg.exec("TRUNCATE users CASCADE");
  mocks.tasks.length = 0;
  mocks.allow.mockResolvedValue(true);
  mocks.human.mockResolvedValue(true);
  mocks.signIn.mockClear();
  mocks.email.mockClear();
  vi.stubEnv("AUTH_SECRET", "a-long-test-secret-value");
  vi.stubEnv("AUTH_URL", "https://example.test");
  vi.stubEnv("COMMITTEE_NOTIFY_EMAILS", "committee@dcu.ie,other@dcu.ie");
  vi.stubEnv("REQUIRE_VERIFICATION", "");
  vi.stubEnv("ABLY_API_KEY", "");
  vi.stubEnv("ADMIN_PASSWORD", "a-long-admin-password");
  vi.stubEnv("SESSION_SECRET", "a-long-session-secret");
  vi.stubEnv("CRON_SECRET", "cron-secret");
  const make = async (email: string) => ({ id: await addUser(pg, email), email });
  [seller, buyer, committee, stranger] = [
    await make("seller@example.com"), await make("buyer@example.com"),
    await make("committee@dcu.ie"), await make("stranger@example.com"),
  ];
  mocks.user = seller;
});

const as = (user: typeof seller | null) => void (mocks.user = user);

async function listAndVerify() {
  const created = await json(await listings.POST(request(listing)));
  await flush();
  as(committee);
  await committeeDecide.POST(request({ ticketId: created.data.id, decision: "verified" }));
  return created.data.id as string;
}

async function dealBetween() {
  const ticketId = await listAndVerify();
  as(buyer);
  const opened = await json(await requestRoute.POST(request({ name: "Bob", turnstileToken: "ok" }), ctx(ticketId)));
  return { ticketId, dealId: opened.data.dealId as string };
}

describe("listings", () => {
  it("creates an unverified listing, emails the committee once, and hides it from buyers", async () => {
    const response = await json(await listings.POST(request(listing)));
    expect(response.success).toBe(true);
    await flush();
    expect(mocks.email).toHaveBeenCalledTimes(1); // one email for the whole list
    expect((await pg.query("SELECT verification FROM tickets")).rows).toEqual([{ verification: "unverified" }]);
    expect((await json(await publicList.GET())).data).toEqual([]);
    expect((await pg.query("SELECT name FROM users WHERE id = $1", [seller.id])).rows[0]).toEqual({ name: "Sally Seller" });
  });

  it("goes live at once when verification is off", async () => {
    vi.stubEnv("REQUIRE_VERIFICATION", "false");
    await listings.POST(request(listing));
    expect((await json(await publicList.GET())).data).toHaveLength(1);
  });

  it("rejects duplicates, anonymous users and cross-site posts", async () => {
    await listings.POST(request(listing));
    const duplicate = await listings.POST(request({ ...listing, holderEmail: "HOLDER@example.com", event: "science ball" }));
    expect(duplicate.status).toBe(409);
    expect((await listings.POST(request({ ...listing, event: "Other", askingPrice: "99" }))).status).toBe(200);
    expect((await listings.POST(request(listing, { origin: "https://evil.example" }))).status).toBe(403);
    as(null);
    expect((await listings.POST(request(listing))).status).toBe(401);
  });

  it("refuses when the human check or the rate limit fails", async () => {
    mocks.human.mockResolvedValue(false);
    expect((await listings.POST(request(listing))).status).toBe(403);
    mocks.human.mockResolvedValue(true);
    mocks.allow.mockResolvedValue(false);
    expect((await listings.POST(request(listing))).status).toBe(429);
  });

  it("validates input", async () => {
    for (const bad of [{ eventDate: "2001-01-01" }, { askingPrice: "free" }, { holderEmail: "nope" }, { consent: false }]) {
      expect((await listings.POST(request({ ...listing, ...bad }))).status).toBe(400);
    }
    expect((await listings.POST(request("{not json"))).status).toBe(400);
  });

  it("public API never contains contact details", async () => {
    await listAndVerify();
    const body = JSON.stringify(await json(await publicList.GET()));
    for (const secret of ["seller@example.com", "holder@example.com", "Holder", "Sally"]) expect(body).not.toContain(secret);
  });
});

describe("committee decisions", () => {
  it("only the committee can decide from the page", async () => {
    const created = await json(await listings.POST(request(listing)));
    for (const user of [seller, buyer, null]) {
      as(user);
      expect((await committeeDecide.POST(request({ ticketId: created.data.id, decision: "verified" }))).status).toBe(user ? 403 : 401);
    }
  });

  it("only the committee can remove a listing, which also cancels its open deal", async () => {
    const { ticketId, dealId } = await dealBetween();
    for (const user of [seller, buyer, null]) {
      as(user);
      expect((await committeeRemove.POST(request({ ticketId }))).status).toBe(user ? 403 : 401);
    }
    as(committee);
    expect((await listActive(mocks.db as Db)).map((row) => row.id)).toEqual([ticketId]);
    mocks.email.mockClear();
    expect((await committeeRemove.POST(request({ ticketId }))).status).toBe(200);
    await flush();
    const sent = (mocks.email.mock.calls as unknown as [{ to: string[]; subject: string; text: string }][])
      .map(([mail]) => mail)
      .filter((mail) => mail.subject.startsWith("Ticket listing removed"));
    expect(sent.map((mail) => mail.to.length)).toEqual([1, 1, 2]); // seller, buyer, committee
    expect(sent[2].text).toContain("(was requested)");
    expect((await buildRow(mocks.db as Db, ticketId))?.[8]).toBe("Removed");
    expect(await listActive(mocks.db as Db)).toEqual([]);
    expect((await pg.query("SELECT status FROM deals WHERE id = $1", [dealId])).rows[0]).toEqual({ status: "cancelled" });
    expect((await committeeRemove.POST(request({ ticketId }))).status).toBe(404);
    expect((await committeeRemove.POST(request({ ticketId: "nope" }))).status).toBe(400);
  });

  it("only the seller can change the price, and not while a deal is open", async () => {
    const { ticketId } = await dealBetween();
    const price = (askingPrice: string) => priceRoute.POST(request({ askingPrice }), ctx(ticketId));
    for (const user of [buyer, null]) {
      as(user);
      expect((await price("10")).status).toBe(user ? 404 : 401);
    }
    as(seller);
    expect((await price("10")).status).toBe(409);
    await pg.query("UPDATE deals SET status = 'cancelled'");
    expect((await price("free")).status).toBe(400);
    expect((await price("40.50")).status).toBe(200);
    expect((await pg.query("SELECT asking_cents FROM tickets")).rows).toEqual([{ asking_cents: 4050 }]);
    await pg.query("UPDATE tickets SET listing_state = 'removed'");
    expect((await price("5")).status).toBe(404);
  });

  it("first email-link decision wins and the second sees who handled it", async () => {
    as(seller);
    const created = await json(await listings.POST(request(listing)));
    await flush();
    const id = created.data.id as string;
    as(null);
    const accept = createDecisionToken(id, "verified");
    const reject = createDecisionToken(id, "rejected");

    expect((await decide.POST(request({ token: accept }))).status).toBe(400); // must say who
    expect((await decide.POST(request({ token: accept, by: "nobody@example.com" }))).status).toBe(400);
    expect((await json(await decide.POST(request({ token: accept, by: "committee@dcu.ie" })))).data).toEqual({ decided: true, ticketId: id, cancelled: [] });
    const late = await json(await decide.POST(request({ token: reject, by: "other@dcu.ie" })));
    expect(late.data).toMatchObject({ decided: false, by: "committee:committee@dcu.ie" });
    expect((await pg.query("SELECT verification, decided_by FROM tickets")).rows).toEqual([{ verification: "verified", decided_by: "committee:committee@dcu.ie" }]);
    expect((await decide.POST(request({ token: "bad.token" }))).status).toBe(400);
  });

  it("uses the session identity for a signed-in committee member", async () => {
    const created = await json(await listings.POST(request(listing)));
    as(committee);
    const result = await json(await decide.POST(request({ token: createDecisionToken(created.data.id, "rejected") })));
    expect(result.data.decided).toBe(true);
    expect((await pg.query("SELECT decided_by FROM tickets")).rows[0]).toEqual({ decided_by: "committee:committee@dcu.ie" });
  });
});

describe("deal flow over the API", () => {
  async function press(dealId: string, user: typeof seller, name: string) {
    as(user);
    return json(await action.POST(request({ action: name }), ctx(dealId)));
  }

  it("runs a full deal, and sends the committee email when both agree", async () => {
    const { dealId } = await dealBetween();
    for (const [who, name] of [[seller, "accept"], [seller, "agree"], [buyer, "agree"], [buyer, "paid"], [seller, "received"], [buyer, "got"]] as const) {
      expect((await press(dealId, who, name)).success).toBe(true);
    }
    await flush();
    const agreementMails = mocks.email.mock.calls.filter((call) => (call as unknown as [{ subject: string }])[0].subject.startsWith("Ticket sale agreed"));
    // Seller, buyer and committee each get their own.
    expect(agreementMails).toHaveLength(3);
    expect((await pg.query("SELECT status FROM deals")).rows).toEqual([{ status: "completed" }]);
  });

  it("keeps a second buyer out once the first is reserved", async () => {
    const { ticketId, dealId } = await dealBetween();
    await press(dealId, seller, "accept");
    as(stranger);
    const late = await requestRoute.POST(request({ name: "Late", turnstileToken: "ok" }), ctx(ticketId));
    expect(late.status).toBe(409);
    expect((await json(late)).error).toMatch(/reserved/);
  });

  it("stops the wrong person and the wrong stage", async () => {
    const { dealId } = await dealBetween();
    expect((await press(dealId, buyer, "accept")).success).toBe(false);
    expect((await press(dealId, stranger, "cancel")).error).toBe("That deal does not exist.");
    expect((await json(await action.POST(request({ action: "explode" }), ctx(dealId)))).success).toBe(false);
    expect((await action.POST(request({ action: "cancel" }), ctx("not-a-uuid"))).status).toBe(404);
  });

  it("a third user cannot read, post to, report on, or get a token for someone else's chat", async () => {
    vi.stubEnv("ABLY_API_KEY", "app.key:secret");
    const { dealId } = await dealBetween();
    as(buyer);
    const posted = await json(await messages.POST(request({ body: "private" }), ctx(dealId)));
    expect(posted.success).toBe(true);
    as(stranger);
    const read = await messages.GET(request(undefined, {}, "GET"), ctx(dealId));
    expect(read.status).toBe(404);
    expect((await messages.POST(request({ body: "hi" }), ctx(dealId))).status).toBe(404);
    expect((await report.POST(request({ messageId: posted.data.message.id }), ctx(dealId))).status).toBe(404);
    expect((await ablyToken.GET(request(undefined, {}, "GET"), ctx(dealId))).status).toBe(404);
    expect(JSON.stringify(await json(read))).not.toContain("private");
  });

  it("issues a token limited to this deal's channel, subscribe only", async () => {
    vi.stubEnv("ABLY_API_KEY", "app.key:secret");
    const { dealId } = await dealBetween();
    as(buyer);
    const { data } = await json(await ablyToken.GET(request(undefined, {}, "GET"), ctx(dealId)));
    expect(data.mode).toBe("ably");
    expect(JSON.parse(data.tokenRequest.capability)).toEqual({ [`deal:${dealId}`]: ["subscribe"] });
    expect(data.tokenRequest.clientId).toBe(buyer.id);
  });

  it("falls back to polling when Ably is not set up", async () => {
    const { dealId } = await dealBetween();
    as(seller);
    expect((await json(await ablyToken.GET(request(undefined, {}, "GET"), ctx(dealId)))).data).toEqual({ mode: "poll" });
  });

  it("chat history, polling, and the 1000 character limit", async () => {
    const { dealId } = await dealBetween();
    as(buyer);
    expect((await messages.POST(request({ body: "x".repeat(1001) }), ctx(dealId))).status).toBe(400);
    const first = await json(await messages.POST(request({ body: "one" }), ctx(dealId)));
    as(seller);
    const history = await json(await messages.GET(request(undefined, {}, "GET", `${ORIGIN}/x?since=${encodeURIComponent(new Date(0).toISOString())}`), ctx(dealId)));
    expect(history.data.messages.map((entry: { body: string }) => entry.body)).toEqual(["one"]);
    expect((await json(await messages.GET(request(undefined, {}, "GET", `${ORIGIN}/x?since=junk`), ctx(dealId)))).data.messages).toEqual([]);
    expect((await report.POST(request({ messageId: first.data.message.id }), ctx(dealId))).status).toBe(200);
  });
});

describe("committee page data and admin", () => {
  it("exports a CSV for the committee only, with formulas neutralised", async () => {
    const { dealId } = await dealBetween();
    await pg.query("UPDATE users SET name = '=HYPERLINK(1)' WHERE id = $1", [buyer.id]);
    as(committee);
    const response = await exportCsv.GET();
    const text = await response.text();
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(text).toContain(dealId);
    expect(text).toContain("'=HYPERLINK(1)");
    as(buyer);
    expect((await exportCsv.GET()).status).toBe(403);
  });

  it("admin can cancel a deal and remove a listing, and needs the admin session", async () => {
    const { ticketId, dealId } = await dealBetween();
    expect((await adminAction.POST(request({ kind: "cancelDeal", id: dealId }))).status).toBe(401);
    const cookie = { cookie: `ticket_admin=${createSession()}` };
    expect((await adminAction.POST(request({ kind: "cancelDeal", id: dealId }, cookie))).status).toBe(200);
    expect((await adminAction.POST(request({ kind: "cancelDeal", id: dealId }, cookie))).status).toBe(409);
    expect((await adminAction.POST(request({ kind: "removeListing", id: ticketId }, cookie))).status).toBe(200);
    await flush();
    expect((await json(await publicList.GET())).data).toEqual([]);
  });
});

describe("sign-in", () => {
  const body = { email: "New@Example.com", turnstileToken: "ok" };

  it("sends a link behind the human check and a per-address limit", async () => {
    expect((await json(await signin.POST(request(body)))).data).toEqual({ sent: true });
    expect(mocks.signIn).toHaveBeenCalledWith("resend", expect.objectContaining({ email: "new@example.com", redirect: false }));
    mocks.human.mockResolvedValue(false);
    expect((await signin.POST(request(body))).status).toBe(403);
  });

  it("limits per IP and per address", async () => {
    mocks.allow.mockImplementation(async (bucket?: string) => bucket !== "signinEmail");
    expect((await signin.POST(request(body))).status).toBe(429);
    mocks.allow.mockImplementation(async (bucket?: string) => bucket !== "signinIp");
    expect((await signin.POST(request(body))).status).toBe(429);
    expect(mocks.signIn).not.toHaveBeenCalled();
  });

  it("says so when the email could not be sent, and rejects bad addresses", async () => {
    mocks.signIn.mockRejectedValueOnce(new Error("resend down"));
    expect((await signin.POST(request(body))).status).toBe(502);
    mocks.signIn.mockResolvedValueOnce("http://localhost/tickets/signin?error=1?error=Configuration" as never);
    expect((await signin.POST(request(body))).status).toBe(502);
    expect((await signin.POST(request({ ...body, email: "nope" }))).status).toBe(400);
    expect((await signin.POST(request({ ...body, next: "//evil.example" }))).status).toBe(400);
  });

  it("blocks the built-in sign-in endpoint so the checks cannot be skipped", async () => {
    const blocked = await nextauth.POST(request({}, {}, "POST", `${ORIGIN}/tickets/api/auth/signin/resend`) as never);
    expect(blocked.status).toBe(404);
    expect((await nextauth.POST(request({}, {}, "POST", `${ORIGIN}/tickets/api/auth/signout`) as never)).status).toBe(200);
  });
});

describe("cron", () => {
  it("needs the secret, expires deals and keeps the data tidy", async () => {
    const { dealId } = await dealBetween();
    await pg.query("UPDATE deals SET expires_at = now() - interval '1 hour'");
    expect((await cron.GET(request(undefined, {}, "GET"))).status).toBe(401);
    const response = await json(await cron.GET(request(undefined, { authorization: "Bearer cron-secret" }, "GET")));
    expect(response.data).toMatchObject({ expired: 1 });
    expect((await pg.query("SELECT status FROM deals WHERE id = $1", [dealId])).rows).toEqual([{ status: "expired" }]);
  });
});
