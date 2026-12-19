import { OPEN_STATUSES, type Role } from "./deal-machine";
import { loadDeal, roleOf, type DealRecord } from "./deals-repo";
import type { Db } from "./db";
import { HttpError } from "./http";

export type ChatMessage = {
  id: string;
  role: Role;
  body: string;
  createdAt: string;
  reported: boolean;
};

type MessageRow = { id: string; sender_id: string; body: string; created_at: Date; reported_at: Date | null };

const toMessage = (deal: DealRecord, row: MessageRow): ChatMessage => ({
  id: row.id,
  role: row.sender_id === deal.sellerId ? "seller" : "buyer",
  body: row.body,
  createdAt: row.created_at.toISOString(),
  reported: row.reported_at !== null,
});

/** The party's own view of a deal, or a 404 for anyone else. */
export async function loadForParty(
  db: Db,
  dealId: string,
  userId: string,
): Promise<{ deal: DealRecord; role: Role }> {
  const deal = await loadDeal(db, dealId);
  const role = deal && roleOf(deal, userId);
  if (!deal || !role) throw new HttpError(404, "That deal does not exist.");
  return { deal, role };
}

export async function postMessage(
  db: Db,
  dealId: string,
  userId: string,
  body: string,
): Promise<{ message: ChatMessage; role: Role }> {
  const { deal, role } = await loadForParty(db, dealId, userId);
  if (!(OPEN_STATUSES as readonly string[]).includes(deal.status)) {
    throw new HttpError(409, "This deal is closed, so chat has stopped.");
  }
  const { rows } = await db.query<MessageRow>(
    `INSERT INTO messages (deal_id, sender_id, body) VALUES ($1, $2, $3)
     RETURNING id, sender_id, body, created_at, reported_at`,
    [dealId, userId, body],
  );
  return { message: toMessage(deal, rows[0]), role };
}

/** Oldest first. `since` is an ISO time; the caller de-duplicates by id. */
export async function listMessages(db: Db, deal: DealRecord, since?: string): Promise<ChatMessage[]> {
  const { rows } = await db.query<MessageRow>(
    `SELECT id, sender_id, body, created_at, reported_at FROM (
       SELECT * FROM messages WHERE deal_id = $1 AND ($2::timestamptz IS NULL OR created_at >= $2::timestamptz)
       ORDER BY created_at DESC LIMIT 300
     ) recent ORDER BY created_at`,
    [deal.id, since ?? null],
  );
  return rows.map((row) => toMessage(deal, row));
}

/** Flags the deal for the committee. Chat text is shown to them only after this. */
export async function reportMessage(db: Db, dealId: string, userId: string, messageId: string): Promise<void> {
  const { deal, role } = await loadForParty(db, dealId, userId);
  const { rows } = await db.query<{ id: string }>(
    `WITH m AS (
       UPDATE messages SET reported_at = COALESCE(reported_at, now())
       WHERE id = $2 AND deal_id = $1 RETURNING id
     ), d AS (
       UPDATE deals SET reported_at = COALESCE(reported_at, now()) WHERE id = $1 AND EXISTS (SELECT 1 FROM m)
     ), logged AS (
       INSERT INTO deal_events (ticket_id, deal_id, actor, type)
       SELECT $4::uuid, $1, $3, 'report' FROM m
     )
     SELECT id FROM m`,
    [dealId, messageId, `${role}:${userId}`, deal.ticketId],
  );
  if (!rows[0]) throw new HttpError(404, "That message does not exist.");
}

export async function markSeen(db: Db, dealId: string, role: Role): Promise<void> {
  await db.query(`UPDATE deals SET ${role}_seen_at = now() WHERE id = $1`, [dealId]);
}
