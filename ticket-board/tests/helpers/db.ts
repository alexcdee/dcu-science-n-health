import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const schema = readFileSync(new URL("../../db/schema.sql", import.meta.url), "utf8");

export async function createTestDb(): Promise<PGlite> {
  const db = await PGlite.create();
  await db.exec(schema);
  return db;
}
