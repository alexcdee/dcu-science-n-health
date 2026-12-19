import {
  actionsFor,
  canAct,
  EXPIRY_HOURS,
  nextStatus,
  OPEN_STATUSES,
  type Action,
  type DealStatus,
  type Role,
} from "./deal-machine";
import type { Db } from "./db";
import { HttpError } from "./http";

const NOT_FOUND = "That deal does not exist.";
const HOLDING_SQL = "('reserved', 'agreed', 'paid', 'transferred')";
const OPEN_SQL = `(${OPEN_STATUSES.map((status) => `'${status}'`).join(", ")})`;

export type DealRecord = {
  id: string;
  ticketId: string;
  status: DealStatus;
  expiresAt: string;
  sellerId: string;
  sellerName: string | null;
  sellerEmail: string;
  buyerId: string;
  buyerName: string | null;
  buyerEmail: string;
  sellerAgreed: boolean;
  buyerAgreed: boolean;
  reported: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  event: string;
  eventDate: string;
  faceValueCents: number;
  askingCents: number;
};

type DealRow = {
  id: string;
  ticket_id: string;
  status: DealStatus;
  expires_at: Date;
  seller_id: string;
  seller_name: string | null;
  seller_email: string;
  buyer_id: string;
  buyer_name: string | null;
  buyer_email: string;
  seller_agreed_at: Date | null;
  buyer_agreed_at: Date | null;
  reported_at: Date | null;
  created_at: Date;
  updated_at: Date;
  completed_at: Date | null;
  event: string;
  event_date: string;
  face_value_cents: number;
  asking_cents: number;
};

export const DEAL_SELECT = `
  SELECT d.id, d.ticket_id, d.status, d.expires_at, d.seller_agreed_at, d.buyer_agreed_at,
         d.reported_at, d.created_at, d.updated_at, d.completed_at,
         t.seller_id, s.name AS seller_name, s.email AS seller_email,
         d.buyer_id, b.name AS buyer_name, b.email AS buyer_email,
         t.event, t.event_date::text AS event_date, t.face_value_cents, t.asking_cents
  FROM deals d
  JOIN tickets t ON t.id = d.ticket_id
  JOIN users s ON s.id = t.seller_id
  JOIN users b ON b.id = d.buyer_id`;

export const toDealRecord = (row: DealRow): DealRecord => ({
  id: row.id,
  ticketId: row.ticket_id,
  status: row.status,
  expiresAt: row.expires_at.toISOString(),
  sellerId: row.seller_id,
  sellerName: row.seller_name,
  sellerEmail: row.seller_email,
  buyerId: row.buyer_id,
  buyerName: row.buyer_name,
  buyerEmail: row.buyer_email,
  sellerAgreed: row.seller_agreed_at !== null,
  buyerAgreed: row.buyer_agreed_at !== null,
  reported: row.reported_at !== null,
  createdAt: row.created_at.toISOString(),
  updatedAt: row.updated_at.toISOString(),
  completedAt: row.completed_at?.toISOString() ?? null,
  event: row.event,
  eventDate: row.event_date,
  faceValueCents: row.face_value_cents,
  askingCents: row.asking_cents,
});

export async function loadDeal(db: Db, dealId: string): Promise<DealRecord | null> {
  const { rows } = await db.query<DealRow>(`${DEAL_SELECT} WHERE d.id = $1`, [dealId]);
  return rows[0] ? toDealRecord(rows[0]) : null;
}

export const roleOf = (deal: DealRecord, userId: string): Role | null =>
  userId === deal.sellerId ? "seller" : userId === deal.buyerId ? "buyer" : null;

/** Deals past their deadline become expired. Returns the tickets that changed. */
export async function expireDue(db: Db): Promise<string[]> {
  const { rows } = await db.query<{ ticket_id: string }>(
    `WITH due AS (
       SELECT id, status AS previous FROM deals
       WHERE status IN ${OPEN_SQL} AND expires_at <= now() FOR UPDATE
     ), changed AS (
       UPDATE deals d SET status = 'expired', updated_at = now()
       FROM due WHERE d.id = due.id RETURNING d.id, d.ticket_id, due.previous
     ), logged AS (
       INSERT INTO deal_events (ticket_id, deal_id, actor, type, from_status, to_status)
       SELECT ticket_id, id, 'system', 'expire', previous, 'expired' FROM changed
     )
     SELECT DISTINCT ticket_id FROM changed`,
  );
  return rows.map((row) => row.ticket_id);
}

const isUniqueViolation = (error: unknown) => (error as { code?: string }).code === "23505";

/** Opens a private deal. Asking twice returns the deal that already exists. */
export async function requestTicket(
  db: Db,
  input: { ticketId: string; buyerId: string; requireVerification: boolean },
): Promise<{ id: string; ticketId: string }> {
  const { ticketId, buyerId, requireVerification } = input;
  try {
    const { rows } = await db.query<{ id: string }>(
      `WITH ins AS (
         INSERT INTO deals (ticket_id, buyer_id, expires_at)
         SELECT t.id, $2::uuid, now() + make_interval(hours => $3::int) FROM tickets t
         WHERE t.id = $1 AND t.listing_state = 'active' AND t.event_date >= current_date
           AND (t.verification = 'verified' OR NOT $4::boolean) AND t.seller_id <> $2
           AND NOT EXISTS (SELECT 1 FROM deals d WHERE d.ticket_id = t.id AND d.status IN ${HOLDING_SQL})
         RETURNING id, ticket_id
       ), logged AS (
         INSERT INTO deal_events (ticket_id, deal_id, actor, type, to_status)
         SELECT ticket_id, id, 'buyer:' || $2::text, 'request', 'requested' FROM ins
       )
       SELECT id FROM ins`,
      [ticketId, buyerId, EXPIRY_HOURS.requested, requireVerification],
    );
    if (rows[0]) return { id: rows[0].id, ticketId };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const { rows } = await db.query<{ id: string }>(
      `SELECT id FROM deals WHERE ticket_id = $1 AND buyer_id = $2 AND status IN ${OPEN_SQL}`,
      [ticketId, buyerId],
    );
    if (rows[0]) return { id: rows[0].id, ticketId };
    throw new HttpError(409, "This ticket is reserved for someone else right now.");
  }

  const { rows } = await db.query<{ seller_id: string; reserved: boolean }>(
    `SELECT t.seller_id, EXISTS (
       SELECT 1 FROM deals d WHERE d.ticket_id = t.id AND d.status IN ${HOLDING_SQL}) AS reserved
     FROM tickets t
     WHERE t.id = $1 AND t.listing_state = 'active' AND t.event_date >= current_date
       AND (t.verification = 'verified' OR NOT $2::boolean)`,
    [ticketId, requireVerification],
  );
  if (!rows[0]) throw new HttpError(404, "That ticket is no longer available.");
  if (rows[0].seller_id === buyerId) throw new HttpError(400, "You cannot buy your own ticket.");
  throw new HttpError(409, "This ticket is reserved for someone else right now.");
}

export type ActResult = { status: DealStatus; ticketId: string; agreementReached: boolean };

/**
 * Every move is one conditional UPDATE keyed on the status we just read, so two people
 * pressing buttons at once cannot both win. Unique indexes stop a double reservation.
 */
export async function act(db: Db, dealId: string, userId: string, action: Action): Promise<ActResult> {
  const deal = await loadDeal(db, dealId);
  const role = deal && roleOf(deal, userId);
  if (!deal || !role) throw new HttpError(404, NOT_FOUND);
  if (!canAct(deal.status, role, action)) {
    throw new HttpError(409, "That is not possible at this stage. Refresh the page.");
  }

  const actor = `${role}:${userId}`;
  const otherAgreed = role === "seller" ? deal.buyerAgreed : deal.sellerAgreed;
  const to = nextStatus(action, otherAgreed, deal.status);
  const hours = EXPIRY_HOURS[to] ?? 0;
  const own = role === "seller" ? "seller_agreed_at" : "buyer_agreed_at";
  const agreeing = action === "agree";

  const extra = agreeing
    ? `, ${own} = now()`
    : action === "got"
      ? ", completed_at = now()"
      : "";
  const guard = agreeing
    ? `AND ${own} IS NULL`
    : action === "accept"
      ? "AND EXISTS (SELECT 1 FROM tickets t WHERE t.id = deals.ticket_id AND t.listing_state = 'active')"
      : "";

  try {
    const { rows } = await db.query<{ status: DealStatus; ticket_id: string }>(
      `WITH d AS (
         UPDATE deals SET status = $3, updated_at = now(),
           expires_at = CASE WHEN status <> $3 THEN now() + make_interval(hours => $4::int) ELSE expires_at END${extra}
         WHERE id = $1 AND status = $2 ${guard}
         RETURNING id, ticket_id, status
       ), t AS (
         UPDATE tickets SET listing_state = 'completed'
         WHERE id IN (SELECT ticket_id FROM d) AND $5::boolean
       ), logged AS (
         INSERT INTO deal_events (ticket_id, deal_id, actor, type, from_status, to_status)
         SELECT ticket_id, id, $6, $7, $2, status FROM d
       )
       SELECT status, ticket_id FROM d`,
      [dealId, deal.status, to, hours, action === "got", actor, action],
    );
    if (!rows[0]) throw new HttpError(409, "This deal just changed. Refresh the page.");
    return {
      status: rows[0].status,
      ticketId: rows[0].ticket_id,
      agreementReached: agreeing && to === "agreed",
    };
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, "This ticket is already reserved for someone else.");
    }
    throw error;
  }
}

/** Cancels every open deal on a ticket. Used when a listing is removed or rejected. */
export async function cancelOpenDeals(db: Db, ticketId: string, actor: string): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `WITH due AS (
       SELECT id, status AS previous FROM deals
       WHERE ticket_id = $1 AND status IN ${OPEN_SQL} FOR UPDATE
     ), changed AS (
       UPDATE deals d SET status = 'cancelled', updated_at = now()
       FROM due WHERE d.id = due.id RETURNING d.id, d.ticket_id, due.previous
     ), logged AS (
       INSERT INTO deal_events (ticket_id, deal_id, actor, type, from_status, to_status)
       SELECT ticket_id, id, $2, 'cancel', previous, 'cancelled' FROM changed
     )
     SELECT id FROM changed`,
    [ticketId, actor],
  );
  return rows.map((row) => row.id);
}

/** Admin cancel of one deal, whatever its stage. */
export async function adminCancelDeal(db: Db, dealId: string): Promise<string> {
  const deal = await loadDeal(db, dealId);
  if (!deal) throw new HttpError(404, NOT_FOUND);
  if (!(OPEN_STATUSES as readonly string[]).includes(deal.status)) {
    throw new HttpError(409, "That deal is already finished.");
  }
  const { rows } = await db.query<{ id: string }>(
    `WITH changed AS (
       UPDATE deals SET status = 'cancelled', updated_at = now()
       WHERE id = $1 AND status = $2 RETURNING id, ticket_id
     ), logged AS (
       INSERT INTO deal_events (ticket_id, deal_id, actor, type, from_status, to_status)
       SELECT ticket_id, id, 'admin', 'cancel', $2, 'cancelled' FROM changed
     )
     SELECT id FROM changed`,
    [dealId, deal.status],
  );
  if (!rows[0]) throw new HttpError(409, "This deal just changed. Refresh the page.");
  return deal.ticketId;
}

export type DealSummary = {
  id: string;
  status: DealStatus;
  role: Role;
  event: string;
  eventDate: string;
  otherName: string | null;
  updatedAt: string;
  actions: Action[];
};

export async function listDealsFor(db: Db, userId: string): Promise<DealSummary[]> {
  const { rows } = await db.query<DealRow>(
    `${DEAL_SELECT} WHERE d.buyer_id = $1 OR t.seller_id = $1 ORDER BY d.updated_at DESC LIMIT 100`,
    [userId],
  );
  return rows.map(toDealRecord).map((deal) => {
    const role: Role = deal.sellerId === userId ? "seller" : "buyer";
    const youAgreed = role === "seller" ? deal.sellerAgreed : deal.buyerAgreed;
    return {
      id: deal.id,
      status: deal.status,
      role,
      event: deal.event,
      eventDate: deal.eventDate,
      otherName: role === "seller" ? deal.buyerName : deal.sellerName,
      updatedAt: deal.updatedAt,
      actions: actionsFor(deal.status, role, youAgreed),
    };
  });
}
