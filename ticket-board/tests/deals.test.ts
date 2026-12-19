import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  act,
  adminCancelDeal,
  expireDue,
  loadDeal,
  requestTicket,
} from "@/lib/deals-repo";
import { createTicket, decideListing, listPublic, removeListing } from "@/lib/tickets-repo";
import { createTestDb } from "./helpers/db";
import { addTicket, addUser, asDb } from "./helpers/seed";

let pg: PGlite;
beforeAll(async () => {
  pg = await createTestDb();
});
afterAll(() => pg.close());
beforeEach(async () => {
  await pg.exec("TRUNCATE users CASCADE");
});

const db = () => asDb(pg);
const open = (ticketId: string, buyerId: string) =>
  requestTicket(db(), { ticketId, buyerId, requireVerification: true });

async function setup() {
  const seller = await addUser(pg, "seller@example.com");
  const buyer = await addUser(pg, "buyer@example.com");
  const ticket = await addTicket(pg, seller);
  const deal = await open(ticket, buyer);
  return { seller, buyer, ticket, deal: deal.id };
}

describe("deal flow", () => {
  it("runs a full sale and completes the ticket", async () => {
    const { seller, buyer, ticket, deal } = await setup();
    expect((await act(db(), deal, seller, "accept")).status).toBe("reserved");
    expect((await act(db(), deal, seller, "agree")).agreementReached).toBe(false);
    const agreed = await act(db(), deal, buyer, "agree");
    expect(agreed).toMatchObject({ status: "agreed", agreementReached: true });
    await act(db(), deal, buyer, "paid");
    await act(db(), deal, seller, "received");
    expect((await act(db(), deal, buyer, "got")).status).toBe("completed");

    const { rows } = await pg.query<{ listing_state: string }>("SELECT listing_state FROM tickets WHERE id = $1", [ticket]);
    expect(rows[0].listing_state).toBe("completed");
    const events = await pg.query<{ type: string }>("SELECT type FROM deal_events WHERE deal_id = $1 ORDER BY id", [deal]);
    expect(events.rows.map((row) => row.type)).toEqual(["request", "accept", "agree", "agree", "paid", "received", "got"]);
    expect(await listPublic(db(), true)).toEqual([]);
  });

  it("refuses the wrong party and the wrong stage", async () => {
    const { seller, buyer, deal } = await setup();
    const stranger = await addUser(pg, "third@example.com");
    await expect(act(db(), deal, buyer, "accept")).rejects.toMatchObject({ status: 409 });
    await expect(act(db(), deal, stranger, "cancel")).rejects.toMatchObject({ status: 404 });
    await act(db(), deal, seller, "accept");
    await expect(act(db(), deal, seller, "paid")).rejects.toMatchObject({ status: 409 });
    await expect(act(db(), deal, seller, "received")).rejects.toMatchObject({ status: 409 });
    await act(db(), deal, buyer, "agree");
    await expect(act(db(), deal, buyer, "agree")).rejects.toMatchObject({ status: 409 });
  });

  it("lets either side cancel, and nothing moves after", async () => {
    const { seller, buyer, deal } = await setup();
    await act(db(), deal, seller, "accept");
    await act(db(), deal, buyer, "cancel");
    await expect(act(db(), deal, seller, "cancel")).rejects.toMatchObject({ status: 409 });
    expect((await loadDeal(db(), deal))?.status).toBe("cancelled");
  });

  it("two buyers cannot both reserve one ticket, even at the same moment", async () => {
    const { seller, ticket, deal: first } = await setup();
    const second = await open(ticket, await addUser(pg, "buyer2@example.com"));
    const results = await Promise.allSettled([
      act(db(), first, seller, "accept"),
      act(db(), second.id, seller, "accept"),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const { rows } = await pg.query("SELECT 1 FROM deals WHERE status = 'reserved'");
    expect(rows).toHaveLength(1);
  });

  it("tells a late buyer the ticket is reserved", async () => {
    const { seller, ticket, deal } = await setup();
    await act(db(), deal, seller, "accept");
    const late = await addUser(pg, "late@example.com");
    await expect(open(ticket, late)).rejects.toMatchObject({ status: 409, message: /reserved/ });
    expect((await listPublic(db(), true))[0].reserved).toBe(true);
  });

  it("frees the ticket again after a cancel", async () => {
    const { seller, buyer, ticket, deal } = await setup();
    await act(db(), deal, seller, "accept");
    await act(db(), deal, buyer, "cancel");
    const next = await open(ticket, await addUser(pg, "next@example.com"));
    expect((await act(db(), next.id, seller, "accept")).status).toBe("reserved");
  });

  it("returns the same deal when a buyer asks twice", async () => {
    const { buyer, ticket, deal } = await setup();
    expect((await open(ticket, buyer)).id).toBe(deal);
  });

  it("will not let sellers buy their own ticket or buy unverified listings", async () => {
    const { seller, ticket } = await setup();
    await expect(open(ticket, seller)).rejects.toMatchObject({ status: 400 });
    const hidden = await addTicket(pg, seller, {}, false);
    const buyer = await addUser(pg, "b3@example.com");
    await expect(open(hidden, buyer)).rejects.toMatchObject({ status: 404 });
    const live = await requestTicket(db(), { ticketId: hidden, buyerId: buyer, requireVerification: false });
    expect(live.id).toBeTruthy();
  });

  it("expires reservations at read time and frees the ticket", async () => {
    const { seller, ticket, deal } = await setup();
    await act(db(), deal, seller, "accept");
    await pg.query("UPDATE deals SET expires_at = now() - interval '1 minute' WHERE id = $1", [deal]);
    expect(await expireDue(db())).toEqual([ticket]);
    expect((await loadDeal(db(), deal))?.status).toBe("expired");
    expect(await expireDue(db())).toEqual([]);
    const next = await open(ticket, await addUser(pg, "after@example.com"));
    expect((await act(db(), next.id, seller, "accept")).status).toBe("reserved");
  });

  it("does not extend a reservation when only one side agrees", async () => {
    const { seller, deal } = await setup();
    await act(db(), deal, seller, "accept");
    await pg.query("UPDATE deals SET expires_at = now() + interval '1 hour' WHERE id = $1", [deal]);
    await act(db(), deal, seller, "agree");
    const { rows } = await pg.query<{ soon: boolean }>("SELECT expires_at < now() + interval '2 hours' AS soon FROM deals WHERE id = $1", [deal]);
    expect(rows[0].soon).toBe(true);
  });

  it("admin cancel works on open deals only", async () => {
    const { seller, buyer, deal } = await setup();
    await act(db(), deal, seller, "accept");
    await adminCancelDeal(db(), deal);
    await expect(adminCancelDeal(db(), deal)).rejects.toMatchObject({ status: 409 });
    const { rows } = await pg.query<{ actor: string }>("SELECT actor FROM deal_events WHERE type = 'cancel'");
    expect(rows[0].actor).toBe("admin");
    expect(buyer).toBeTruthy();
  });
});

describe("listings", () => {
  it("rejects a second listing of the same ticket, ignoring case", async () => {
    const seller = await addUser(pg, "s@example.com");
    await addTicket(pg, seller, { holderEmail: "Holder@Example.com", event: "Ball" });
    await expect(
      createTicket(db(), {
        sellerId: await addUser(pg, "other@example.com"),
        event: "BALL",
        eventDate: "2099-01-01",
        holderName: "x",
        holderEmail: "holder@example.com",
        faceValueCents: 1,
        askingCents: 1,
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("allows a relist after a removal and caps active listings", async () => {
    const seller = await addUser(pg, "s@example.com");
    const first = await addTicket(pg, seller, { holderEmail: "a@example.com" });
    await removeListing(db(), first, "admin");
    await addTicket(pg, seller, { holderEmail: "a@example.com" });
    await addTicket(pg, seller);
    await addTicket(pg, seller);
    await expect(addTicket(pg, seller)).rejects.toMatchObject({ status: 429 });
  });

  it("first committee decision wins and is recorded", async () => {
    const seller = await addUser(pg, "s@example.com");
    const id = await addTicket(pg, seller, {}, false);
    expect(await decideListing(db(), id, "verified", "a@dcu.ie")).toEqual({ decided: true, ticketId: id });
    const second = await decideListing(db(), id, "rejected", "b@dcu.ie");
    expect(second).toMatchObject({ decided: false, by: "a@dcu.ie" });
    const { rows } = await pg.query<{ actor: string; type: string }>("SELECT actor, type FROM deal_events WHERE type = 'verify'");
    expect(rows).toEqual([{ actor: "a@dcu.ie", type: "verify" }]);
  });

  it("rejecting a listing hides it and cancels its open deals", async () => {
    const { seller, ticket, deal } = await setup();
    await pg.query("UPDATE tickets SET verification = 'unverified' WHERE id = $1", [ticket]);
    await decideListing(db(), ticket, "rejected", "a@dcu.ie");
    expect((await loadDeal(db(), deal))?.status).toBe("cancelled");
    expect(await listPublic(db(), false)).toEqual([]);
    expect(seller).toBeTruthy();
  });

  it("hides unverified listings only while verification is required", async () => {
    const seller = await addUser(pg, "s@example.com");
    await addTicket(pg, seller, {}, false);
    expect(await listPublic(db(), true)).toHaveLength(0);
    expect(await listPublic(db(), false)).toHaveLength(1);
  });

  it("public list exposes no contact details", async () => {
    const seller = await addUser(pg, "seller@example.com");
    await addTicket(pg, seller, { holderEmail: "holder@example.com", holderName: "Secret Holder" });
    const text = JSON.stringify(await listPublic(db(), true));
    for (const secret of ["seller@example.com", "holder@example.com", "Secret Holder"]) {
      expect(text).not.toContain(secret);
    }
  });
});
