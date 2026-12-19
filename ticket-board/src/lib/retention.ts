import { RETENTION_DAYS } from "./config";
import type { Db } from "./db";
import { sheetConfigured, syncTicket } from "./sheet";

const BATCH = 25;

/**
 * 30 days after the event: blank the Sheet row, then delete the ticket. Deleting a ticket
 * cascades to its deals, messages and audit events. A ticket whose Sheet row could not be
 * blanked is kept until tomorrow, so personal data is never left behind in the Sheet.
 */
export async function runRetention(db: Db): Promise<{ tickets: number; users: number }> {
  const { rows } = await db.query<{ id: string }>(
    "SELECT id FROM tickets WHERE event_date < current_date - $1::int ORDER BY event_date LIMIT $2",
    [RETENTION_DAYS, BATCH],
  );
  const ready: string[] = [];
  for (const { id } of rows) {
    if (!sheetConfigured() || (await syncTicket(db, id))) ready.push(id);
  }
  if (ready.length) await db.query("DELETE FROM tickets WHERE id = ANY($1::uuid[])", [ready]);

  const { rows: removed } = await db.query<{ id: string }>(
    `DELETE FROM users u
     WHERE u.created_at < now() - make_interval(days => $1::int)
       AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.seller_id = u.id)
       AND NOT EXISTS (SELECT 1 FROM deals d WHERE d.buyer_id = u.id)
     RETURNING u.id`,
    [RETENTION_DAYS],
  );
  return { tickets: ready.length, users: removed.length };
}
