import type { PGlite } from "@electric-sql/pglite";
import type { Db } from "@/lib/db";
import { createTicket } from "@/lib/tickets-repo";

export const asDb = (db: PGlite): Db => db as unknown as Db;

export async function addUser(db: PGlite, email: string, name = email.split("@")[0]): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "INSERT INTO users (email, name) VALUES ($1, $2) RETURNING id",
    [email, name],
  );
  return rows[0].id;
}

/** A verified listing for an event next year, by default. */
export async function addTicket(
  db: PGlite,
  sellerId: string,
  overrides: Partial<Parameters<typeof createTicket>[1]> = {},
  verified = true,
): Promise<string> {
  const id = await createTicket(asDb(db), {
    sellerId,
    event: "Science Ball",
    eventDate: "2099-01-01",
    holderName: "Holder Name",
    holderEmail: `holder${Math.random()}@example.com`,
    faceValueCents: 2500,
    askingCents: 2500,
    ...overrides,
  });
  if (verified) await db.query("UPDATE tickets SET verification = 'verified' WHERE id = $1", [id]);
  return id;
}
