import type { Db } from "./db";
import { DEAL_SELECT, toDealRecord, type DealRecord } from "./deals-repo";
import type { DecisionTicket } from "./tickets-repo";

const LIMIT = 1000;

export async function listAllDeals(db: Db): Promise<DealRecord[]> {
  const { rows } = await db.query<Parameters<typeof toDealRecord>[0]>(
    `${DEAL_SELECT} ORDER BY d.updated_at DESC LIMIT $1`,
    [LIMIT],
  );
  return rows.map(toDealRecord);
}

export async function listPending(db: Db): Promise<DecisionTicket[]> {
  const { rows } = await db.query<{
    id: string; event: string; event_date: string; email: string; holder_name: string;
    face_value_cents: number; asking_cents: number;
  }>(
    `SELECT t.id, t.event, t.event_date::text AS event_date, u.email, t.holder_name,
            t.face_value_cents, t.asking_cents
     FROM tickets t JOIN users u ON u.id = t.seller_id
     WHERE t.verification = 'unverified' AND t.listing_state = 'active'
     ORDER BY t.created_at LIMIT 200`,
  );
  return rows.map((row) => ({
    id: row.id, event: row.event, eventDate: row.event_date, sellerEmail: row.email,
    holderName: row.holder_name, faceValueCents: row.face_value_cents, askingCents: row.asking_cents,
    verification: "unverified", decidedBy: null, decidedAt: null,
  }));
}

export type ActiveListing = {
  id: string; event: string; eventDate: string; sellerEmail: string; askingCents: number; verification: string;
};

/** Every listing still on the board, so the committee can take down old or mistaken ones. */
export async function listActive(db: Db): Promise<ActiveListing[]> {
  const { rows } = await db.query<{
    id: string; event: string; event_date: string; email: string; asking_cents: number; verification: string;
  }>(
    `SELECT t.id, t.event, t.event_date::text AS event_date, u.email, t.asking_cents, t.verification
     FROM tickets t JOIN users u ON u.id = t.seller_id
     WHERE t.listing_state = 'active'
     ORDER BY t.created_at DESC LIMIT 200`,
  );
  return rows.map((row) => ({
    id: row.id, event: row.event, eventDate: row.event_date, sellerEmail: row.email,
    askingCents: row.asking_cents, verification: row.verification,
  }));
}

// A cell that starts with one of these would run as a formula in Excel or Sheets.
const csvCell = (value: string | number | boolean | null): string => {
  const text = value === null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function dealsToCsv(deals: DealRecord[]): string {
  const header = [
    "deal_id", "ticket_id", "event", "event_date", "status", "seller_name", "seller_email",
    "buyer_name", "buyer_email", "price_eur", "face_value_eur", "created_at", "updated_at",
    "completed_at", "reported",
  ];
  const lines = deals.map((deal) =>
    [
      deal.id, deal.ticketId, deal.event, deal.eventDate, deal.status, deal.sellerName,
      deal.sellerEmail, deal.buyerName, deal.buyerEmail, (deal.askingCents / 100).toFixed(2),
      (deal.faceValueCents / 100).toFixed(2), deal.createdAt, deal.updatedAt, deal.completedAt,
      deal.reported,
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.join(","), ...lines].join("\r\n") + "\r\n";
}
