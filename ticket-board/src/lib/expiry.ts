import { background } from "./background";
import type { Db } from "./db";
import { expireDue } from "./deals-repo";
import { syncMany } from "./sheet";

/** Read-time expiry: Hobby crons run once a day, so every page that lists deals calls this. */
export async function expireOverdue(db: Db): Promise<void> {
  const tickets = await expireDue(db);
  if (tickets.length) background(() => syncMany(db, tickets));
}
