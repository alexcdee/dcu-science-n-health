import { createSign } from "node:crypto";
import { RETENTION_DAYS } from "./config";
import type { Db } from "./db";

/** Column order of the committee Google Sheet. Row 1 of the tab must hold these headings. */
export const SHEET_COLUMNS = [
  "ticket_id", "event", "listed_at", "seller_email", "original_holder_name",
  "original_holder_email", "asking_price", "verification", "deal_status", "new_owner_name",
  "new_owner_email", "completed_at", "last_updated", "decided_by", "decided_at",
] as const;

const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const TIMEOUT_MS = 8000;
const RETRY_DELAYS_MS = [300, 1200];
const DEAL_LABEL: Record<string, string> = {
  reserved: "Reserved", agreed: "Agreed", paid: "Paid", transferred: "Transferred",
  completed: "Completed", cancelled: "Cancelled", expired: "Expired",
};
const VERIFICATION_LABEL: Record<string, string> = {
  unverified: "Unverified", verified: "Verified", rejected: "Rejected",
};

type SheetConfig = { id: string; tab: string; email: string; key: string };

function config(): SheetConfig | null {
  const id = process.env.GOOGLE_SHEET_ID?.trim();
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  // Pasted keys often arrive with literal \n sequences and wrapping quotes.
  const key = process.env.GOOGLE_PRIVATE_KEY?.trim().replace(/^"|"$/g, "").replace(/\\n/g, "\n");
  if (!id || !email || !key) return null;
  return { id, email, key, tab: process.env.GOOGLE_SHEET_TAB?.trim() || "Tickets" };
}

export const sheetConfigured = () => config() !== null;

type Row = {
  id: string;
  event: string;
  created_at: Date;
  seller_email: string;
  holder_name: string;
  holder_email: string;
  asking_cents: number;
  verification: string;
  listing_state: string;
  deal_status: string | null;
  buyer_name: string | null;
  buyer_email: string | null;
  completed_at: Date | null;
  past_retention: boolean;
  decided_by: string | null;
  decided_at: Date | null;
};

const euros = (cents: number) => (cents / 100).toFixed(2);

/**
 * One ticket as one row, always rebuilt from the database. Past the retention period the
 * personal columns are blanked, so the Sheet follows the same 30-day rule as the database.
 */
export async function buildRow(db: Db, ticketId: string): Promise<string[] | null> {
  const { rows } = await db.query<Row>(
    `SELECT t.id, t.event, t.created_at, s.email AS seller_email, t.holder_name, t.holder_email,
            t.asking_cents, t.verification, t.listing_state, d.status AS deal_status,
            b.name AS buyer_name, b.email AS buyer_email, d.completed_at,
            t.event_date < current_date - $2::int AS past_retention, t.decided_by, t.decided_at
     FROM tickets t
     JOIN users s ON s.id = t.seller_id
     LEFT JOIN LATERAL (
       SELECT * FROM deals d WHERE d.ticket_id = t.id AND d.status <> 'requested'
       ORDER BY (d.status IN ('reserved', 'agreed', 'paid', 'transferred', 'completed')) DESC, d.updated_at DESC
       LIMIT 1
     ) d ON true
     LEFT JOIN users b ON b.id = d.buyer_id
     WHERE t.id = $1`,
    [ticketId, RETENTION_DAYS],
  );
  const row = rows[0];
  if (!row) return null;
  const scrub = row.past_retention;
  const hasOwner = row.deal_status !== null && !["cancelled", "expired"].includes(row.deal_status);
  const person = (value: string | null | undefined) => (scrub ? "" : (value ?? ""));
  return [
    row.id,
    row.event,
    row.created_at.toISOString(),
    person(row.seller_email),
    person(row.holder_name),
    person(row.holder_email),
    euros(row.asking_cents),
    VERIFICATION_LABEL[row.verification] ?? row.verification,
    // A removed listing says so, whatever stage its deal had reached.
    row.listing_state === "removed" ? "Removed" : row.deal_status ? (DEAL_LABEL[row.deal_status] ?? "None") : "None",
    hasOwner ? person(row.buyer_name) : "",
    hasOwner ? person(row.buyer_email) : "",
    row.completed_at?.toISOString() ?? "",
    new Date().toISOString(),
    row.decided_by?.replace(/^committee:/, "") ?? "",
    row.decided_at?.toISOString() ?? "",
  ];
}

let cachedToken: { value: string; expiresAt: number } | null = null;

async function accessToken(cfg: SheetConfig): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
    iss: cfg.email, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(cfg.key, "base64url");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Google sign-in failed (${response.status})`);
  const { access_token, expires_in } = (await response.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: access_token, expiresAt: Date.now() + expires_in * 1000 };
  return access_token;
}

async function sheetsFetch(cfg: SheetConfig, path: string, init: RequestInit = {}) {
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${cfg.id}/${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${await accessToken(cfg)}`,
      "content-type": "application/json",
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    if (response.status === 401) cachedToken = null;
    throw new Error(`Google Sheets answered ${response.status}`);
  }
  return (await response.json()) as { values?: string[][] };
}

// shortcut: look-up-then-append is not atomic, so two first writes for one ticket at the same
// moment (a cron retry racing a user action) could append twice; use a lock if that is seen.
/** Updates the row with this ticket_id, or appends one. */
async function writeRow(cfg: SheetConfig, row: string[]): Promise<void> {
  const tab = encodeURIComponent(`'${cfg.tab.replace(/'/g, "''")}'`);
  const lastColumn = String.fromCharCode(64 + SHEET_COLUMNS.length);
  const { values } = await sheetsFetch(cfg, `values/${tab}!A:A`);
  const index = (values ?? []).findIndex((cells) => cells[0] === row[0]);
  const body = JSON.stringify({ values: [row] });
  if (index >= 0) {
    await sheetsFetch(cfg, `values/${tab}!A${index + 1}:${lastColumn}${index + 1}?valueInputOption=RAW`, {
      method: "PUT",
      body,
    });
  } else {
    await sheetsFetch(
      cfg,
      `values/${tab}!A:${lastColumn}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      { method: "POST", body },
    );
  }
}

async function withRetry<T>(action: () => Promise<T>): Promise<T> {
  for (const delay of RETRY_DELAYS_MS) {
    try {
      return await action();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return action();
}

const queue = (db: Db, ticketId: string, reason: string) =>
  db.query(
    `INSERT INTO sheet_sync_queue (ticket_id, attempts, last_error) VALUES ($1, 1, $2)
     ON CONFLICT (ticket_id) DO UPDATE
       SET attempts = sheet_sync_queue.attempts + 1, last_error = EXCLUDED.last_error`,
    [ticketId, reason.slice(0, 300)],
  );

/**
 * Mirrors one ticket to the Sheet. On failure the ticket is queued for the daily cron, so
 * nothing is lost. The database stays the source of truth.
 */
export async function syncTicket(db: Db, ticketId: string): Promise<boolean> {
  try {
    const cfg = config();
    if (!cfg) {
      await queue(db, ticketId, "Google Sheet is not configured");
      return false;
    }
    const row = await buildRow(db, ticketId);
    if (row) await withRetry(() => writeRow(cfg, row));
    await db.query("DELETE FROM sheet_sync_queue WHERE ticket_id = $1", [ticketId]);
    return true;
  } catch (error) {
    console.error("Sheet sync failed:", (error as Error).message);
    await queue(db, ticketId, (error as Error).message).catch((queueError) =>
      console.error("Could not queue sheet sync:", (queueError as Error).message),
    );
    return false;
  }
}

export async function drainSheetQueue(db: Db, limit = 20): Promise<{ synced: number; waiting: number }> {
  if (!config()) return { synced: 0, waiting: 0 };
  const { rows } = await db.query<{ ticket_id: string }>(
    "SELECT ticket_id FROM sheet_sync_queue ORDER BY queued_at LIMIT $1",
    [limit],
  );
  let synced = 0;
  for (const { ticket_id } of rows) if (await syncTicket(db, ticket_id)) synced += 1;
  return { synced, waiting: rows.length - synced };
}

export async function syncMany(db: Db, ticketIds: string[]): Promise<void> {
  for (const id of new Set(ticketIds)) await syncTicket(db, id);
}
