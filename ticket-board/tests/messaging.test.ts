import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { listMessages, loadForParty, postMessage, reportMessage } from "@/lib/chat-repo";
import { createDecisionToken, readDecisionToken } from "@/lib/decision-token";
import { act, loadDeal, requestTicket } from "@/lib/deals-repo";
import { messageSchema } from "@/lib/schemas";
import { createTestDb } from "./helpers/db";
import { addTicket, addUser, asDb } from "./helpers/seed";

const sent = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/email", () => ({ sendEmailQuietly: sent }));

import { notifyAgreement, notifyNewListing, notifyNewMessage } from "@/lib/notify";

let pg: PGlite;
beforeAll(async () => {
  pg = await createTestDb();
});
afterAll(() => pg.close());
beforeEach(async () => {
  await pg.exec("TRUNCATE users CASCADE");
  sent.mockClear();
  vi.stubEnv("AUTH_SECRET", "a-long-test-secret-value");
  vi.stubEnv("AUTH_URL", "https://example.test");
  vi.stubEnv("COMMITTEE_NOTIFY_EMAILS", "a@dcu.ie, B@dcu.ie");
  vi.stubEnv("COMMITTEE_EMAIL", "");
});

const db = () => asDb(pg);
async function deal() {
  const seller = await addUser(pg, "seller@example.com", "Sally");
  const buyer = await addUser(pg, "buyer@example.com", "Bob");
  const ticket = await addTicket(pg, seller);
  const { id } = await requestTicket(db(), { ticketId: ticket, buyerId: buyer, requireVerification: true });
  return { seller, buyer, ticket, id };
}
const lastCall = () => (sent.mock.calls.at(-1) as unknown as [{ to: string[]; subject: string; text: string }])[0];

describe("chat", () => {
  it("saves, lists, reports and is closed to outsiders", async () => {
    const { seller, buyer, id } = await deal();
    const { message } = await postMessage(db(), id, buyer, "hello <script>");
    expect(message).toMatchObject({ role: "buyer", body: "hello <script>" });
    await postMessage(db(), id, seller, "hi");

    const outsider = await addUser(pg, "third@example.com");
    await expect(postMessage(db(), id, outsider, "let me in")).rejects.toMatchObject({ status: 404 });
    await expect(loadForParty(db(), id, outsider)).rejects.toMatchObject({ status: 404 });
    await expect(reportMessage(db(), id, outsider, message.id)).rejects.toMatchObject({ status: 404 });

    expect((await loadDeal(db(), id))?.reported).toBe(false);
    await reportMessage(db(), id, seller, message.id);
    const loaded = (await loadDeal(db(), id))!;
    expect(loaded.reported).toBe(true);
    const all = await listMessages(db(), loaded);
    expect(all.map((entry) => entry.reported)).toEqual([true, false]);
    expect(await listMessages(db(), loaded, new Date(Date.now() + 60_000).toISOString())).toEqual([]);
    await expect(reportMessage(db(), id, seller, crypto.randomUUID())).rejects.toMatchObject({ status: 404 });
    const events = await pg.query("SELECT 1 FROM deal_events WHERE type = 'report'");
    expect(events.rows).toHaveLength(1);
  });

  it("stops chat once the deal is closed", async () => {
    const { buyer, id } = await deal();
    await act(db(), id, buyer, "cancel");
    await expect(postMessage(db(), id, buyer, "hello?")).rejects.toMatchObject({ status: 409 });
  });

  it("limits a message to 1000 characters of text", () => {
    expect(messageSchema.safeParse({ body: "a".repeat(1000) }).success).toBe(true);
    expect(messageSchema.safeParse({ body: "a".repeat(1001) }).success).toBe(false);
    expect(messageSchema.safeParse({ body: "   " }).success).toBe(false);
  });
});

describe("emails", () => {
  it("sends ONE new-listing email to the whole list, with working accept and reject links", async () => {
    const { ticket } = await deal();
    await notifyNewListing(db(), ticket);
    expect(sent).toHaveBeenCalledTimes(1);
    const mail = lastCall();
    expect(mail.to).toEqual(["a@dcu.ie", "b@dcu.ie"]);
    expect(mail.text).toContain("seller@example.com");
    const links = [...mail.text.matchAll(/https:\/\/example\.test\/tickets\/decide\/(\S+)/g)].map((match) => readDecisionToken(match[1]));
    expect(links).toEqual([
      { ticketId: ticket, decision: "verified" },
      { ticketId: ticket, decision: "rejected" },
    ]);
  });

  it("sends the committee both names and emails when a sale is agreed, and no ticket file", async () => {
    const { seller, buyer, id } = await deal();
    vi.stubEnv("COMMITTEE_EMAIL", "committee@dcu.ie");
    await act(db(), id, seller, "accept");
    await act(db(), id, seller, "agree");
    await act(db(), id, buyer, "agree");
    await notifyAgreement(db(), id);
    const mail = lastCall();
    expect(mail.to).toEqual(["committee@dcu.ie"]);
    for (const part of ["Sally <seller@example.com>", "Bob <buyer@example.com>", `/tickets/deal/${id}`, "Science Ball"]) {
      expect(mail.text).toContain(part);
    }
  });

  it("emails about a new message at most once per 10 minutes, never with its text", async () => {
    const { id } = await deal();
    await notifyNewMessage(db(), id, "buyer");
    await notifyNewMessage(db(), id, "buyer");
    expect(sent).toHaveBeenCalledTimes(1);
    expect(lastCall()).toMatchObject({ to: ["seller@example.com"] });
    expect(lastCall().text).not.toMatch(/secret message/);

    await pg.query("UPDATE deals SET seller_notified_at = now() - interval '11 minutes' WHERE id = $1", [id]);
    await notifyNewMessage(db(), id, "buyer");
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it("does not email someone who is looking at the deal right now", async () => {
    const { id } = await deal();
    await pg.query("UPDATE deals SET seller_seen_at = now() WHERE id = $1", [id]);
    await notifyNewMessage(db(), id, "buyer");
    expect(sent).not.toHaveBeenCalled();
  });
});

describe("decision links", () => {
  it("accept only untampered, unexpired tokens for the right answer", () => {
    const id = crypto.randomUUID();
    const token = createDecisionToken(id, "verified");
    expect(readDecisionToken(token)).toEqual({ ticketId: id, decision: "verified" });
    expect(readDecisionToken(`${token}x`)).toBeNull();
    expect(readDecisionToken("garbage")).toBeNull();
    const [body] = token.split(".");
    const flipped = Buffer.from(JSON.stringify({ t: id, d: "rejected", e: Date.now() + 1e9 })).toString("base64url");
    expect(readDecisionToken(`${flipped}.${token.split(".")[1]}`)).toBeNull();
    expect(body).toBeTruthy();
    expect(readDecisionToken(token, Date.now() + 8 * 86_400_000)).toBeNull();
    expect(readDecisionToken(token, Date.now() + 6 * 86_400_000)).not.toBeNull();
  });

  it("refuses to sign without a real secret", () => {
    vi.stubEnv("AUTH_SECRET", "short");
    expect(() => createDecisionToken(crypto.randomUUID(), "verified")).toThrow();
  });
});
