import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";

export type Db = {
  query<Row>(text: string, params?: unknown[]): Promise<{ rows: Row[] }>;
};

let pool: Pool | undefined;

export function getPool(): Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    pool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 5000,
      connectionTimeoutMillis: 10_000,
    });
    pool.on("error", (error) => console.error("Database pool error:", error.message));
    attachDatabasePool(pool);
  }
  return pool;
}

export const getDb = (): Db => getPool() as unknown as Db;
