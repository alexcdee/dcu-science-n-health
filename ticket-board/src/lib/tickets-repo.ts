import { MAX_ACTIVE_LISTINGS } from "./config";
import { cancelOpenDeals } from "./deals-repo";
import { OPEN_STATUSES } from "./deal-machine";
import type { Db } from "./db";
import { HttpError } from "./http";

export type NewTicket = {
  sellerId: string;
  event: string;
  eventDate: string;
  holderName: string;
  holderEmail: string;
  askingCents: number;
};

/** What the public may see: no names, no emails. */
export type PublicTicket = {
  id: string;
  event: string;
  eventDate: string;
  askingCents: number;
  reserved: boolean;
};

export type Decision = "verified" | "rejected";
export type DecisionOutcome =
  | { decided: true; ticketId: string; cancelled: string[] }
  | { decided: false; by: string | null; at: string | null };

const isUniqueViolation = (error: unknown) => (error as { code?: string }).code === "23505";

export async function createTicket(db: Db, input: NewTicket): Promise<string> {
  try {
    const { rows } = await db.query<{ id: string }>(
      `WITH ins AS (
         INSERT INTO tickets (seller_id, event, event_date, holder_name, holder_email,
                              asking_cents)
         SELECT $1::uuid, $2::text, $3::date, $4::text, $5::text, $6::int
         WHERE (SELECT count(*) FROM tickets WHERE seller_id = $1 AND listing_state = 'active') < $7
         RETURNING id
       ), logged AS (
         INSERT INTO deal_events (ticket_id, actor, type) SELECT id, 'seller:' || $1::text, 'list' FROM ins
       )
       SELECT id FROM ins`,
      [
        input.sellerId,
        input.event,
        input.eventDate,
        input.holderName,
        input.holderEmail,
        input.askingCents,
        MAX_ACTIVE_LISTINGS,
      ],
    );
    if (!rows[0]) {
      throw new HttpError(429, `You can have ${MAX_ACTIVE_LISTINGS} active listings at a time.`);
    }
    return rows[0].id;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, "This ticket is already listed, or has already been sold.");
    }
    throw error;
  }
}

export async function listPublic(db: Db, requireVerification: boolean): Promise<PublicTicket[]> {
  const { rows } = await db.query<{
    id: string;
    event: string;
    event_date: string;
    asking_cents: number;
    reserved: boolean;
  }>(
    `SELECT t.id, t.event, t.event_date::text AS event_date, t.asking_cents,
            EXISTS (SELECT 1 FROM deals d WHERE d.ticket_id = t.id
                    AND d.status IN ('reserved', 'agreed', 'paid', 'transferred')) AS reserved
     FROM tickets t
     WHERE t.listing_state = 'active' AND t.event_date >= current_date
       AND (t.verification = 'verified' OR NOT $1::boolean)
     ORDER BY t.event_date, t.created_at LIMIT 200`,
    [requireVerification],
  );
  return rows.map((row) => ({
    id: row.id,
    event: row.event,
    eventDate: row.event_date,
    askingCents: row.asking_cents,
    reserved: row.reserved,
  }));
}

export type MyListing = PublicTicket & { verification: string; listingState: string };

export async function listMine(db: Db, userId: string): Promise<MyListing[]> {
  const { rows } = await db.query<{
    id: string;
    event: string;
    event_date: string;
    asking_cents: number;
    verification: string;
    listing_state: string;
    reserved: boolean;
  }>(
    `SELECT t.id, t.event, t.event_date::text AS event_date, t.asking_cents,
            t.verification, t.listing_state,
            EXISTS (SELECT 1 FROM deals d WHERE d.ticket_id = t.id
                    AND d.status IN ('reserved', 'agreed', 'paid', 'transferred')) AS reserved
     FROM tickets t WHERE t.seller_id = $1 ORDER BY t.created_at DESC LIMIT 100`,
    [userId],
  );
  return rows.map((row) => ({
    id: row.id,
    event: row.event,
    eventDate: row.event_date,
    askingCents: row.asking_cents,
    reserved: row.reserved,
    verification: row.verification,
    listingState: row.listing_state,
  }));
}

/** First decision wins; the conditional UPDATE is what makes later clicks do nothing. */
export async function decideListing(
  db: Db,
  ticketId: string,
  decision: Decision,
  actor: string,
): Promise<DecisionOutcome> {
  const { rows } = await db.query<{ id: string }>(
    `WITH changed AS (
       UPDATE tickets SET verification = $2, decided_by = $3, decided_at = now(),
         listing_state = CASE WHEN $2 = 'rejected' THEN 'removed' ELSE listing_state END
       WHERE id = $1 AND verification = 'unverified' AND listing_state = 'active' RETURNING id
     ), logged AS (
       INSERT INTO deal_events (ticket_id, actor, type)
       SELECT id, $3, CASE WHEN $2 = 'verified' THEN 'verify' ELSE 'reject' END FROM changed
     )
     SELECT id FROM changed`,
    [ticketId, decision, actor],
  );
  if (rows[0]) {
    const cancelled = decision === "rejected" ? await cancelOpenDeals(db, ticketId, actor) : [];
    return { decided: true, ticketId, cancelled };
  }
  const { rows: existing } = await db.query<{ decided_by: string | null; decided_at: Date | null }>(
    "SELECT decided_by, decided_at FROM tickets WHERE id = $1",
    [ticketId],
  );
  if (!existing[0]) throw new HttpError(404, "That listing does not exist.");
  return {
    decided: false,
    by: existing[0].decided_by,
    at: existing[0].decided_at?.toISOString() ?? null,
  };
}

/** The seller may change the price while the listing is live, but not under a buyer who is mid-deal. */
export async function setAskingPrice(db: Db, ticketId: string, sellerId: string, askingCents: number): Promise<void> {
  const open = OPEN_STATUSES.map((status) => `'${status}'`).join(", ");
  const { rows } = await db.query<{ id: string }>(
    `WITH changed AS (
       UPDATE tickets SET asking_cents = $3
       WHERE id = $1 AND seller_id = $2 AND listing_state = 'active'
         AND NOT EXISTS (SELECT 1 FROM deals WHERE ticket_id = $1 AND status IN (${open}))
       RETURNING id
     ), logged AS (
       INSERT INTO deal_events (ticket_id, actor, type) SELECT id, 'seller:' || $2::text, 'price' FROM changed
     )
     SELECT id FROM changed`,
    [ticketId, sellerId, askingCents],
  );
  if (rows[0]) return;
  const { rows: mine } = await db.query<{ listing_state: string }>(
    "SELECT listing_state FROM tickets WHERE id = $1 AND seller_id = $2",
    [ticketId, sellerId],
  );
  if (mine[0]?.listing_state !== "active") throw new HttpError(404, "That listing is not active.");
  throw new HttpError(409, "A buyer has an open deal on this ticket. Cancel the deal first, then change the price.");
}

/** Admin removal. A completed sale stays on record. */
export async function removeListing(db: Db, ticketId: string, actor: string): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `WITH changed AS (
       UPDATE tickets SET listing_state = 'removed' WHERE id = $1 AND listing_state = 'active' RETURNING id
     ), logged AS (
       INSERT INTO deal_events (ticket_id, actor, type) SELECT id, $2, 'remove' FROM changed
     )
     SELECT id FROM changed`,
    [ticketId, actor],
  );
  if (!rows[0]) throw new HttpError(404, "That listing is not active.");
  return cancelOpenDeals(db, ticketId, actor);
}

export type DecisionTicket = {
  id: string;
  event: string;
  eventDate: string;
  sellerEmail: string;
  holderName: string;
  askingCents: number;
  verification: string;
  decidedBy: string | null;
  decidedAt: string | null;
};

export async function getTicketForDecision(db: Db, ticketId: string): Promise<DecisionTicket | null> {
  const { rows } = await db.query<{
    id: string;
    event: string;
    event_date: string;
    email: string;
    holder_name: string;
    asking_cents: number;
    verification: string;
    decided_by: string | null;
    decided_at: Date | null;
  }>(
    `SELECT t.id, t.event, t.event_date::text AS event_date, u.email, t.holder_name,
            t.asking_cents, t.verification, t.decided_by, t.decided_at
     FROM tickets t JOIN users u ON u.id = t.seller_id WHERE t.id = $1`,
    [ticketId],
  );
  const row = rows[0];
  return row
    ? {
        id: row.id,
        event: row.event,
        eventDate: row.event_date,
        sellerEmail: row.email,
        holderName: row.holder_name,
        askingCents: row.asking_cents,
        verification: row.verification,
        decidedBy: row.decided_by,
        decidedAt: row.decided_at?.toISOString() ?? null,
      }
    : null;
}

export async function setUserName(db: Db, userId: string, name: string): Promise<void> {
  await db.query("UPDATE users SET name = $2 WHERE id = $1", [userId, name]);
}
