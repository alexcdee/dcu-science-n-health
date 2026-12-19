// Local testing only: creates (or finds) a user and a 30-day session, and prints the cookie.
// Usage: DATABASE_URL=... node scripts/dev-login.mjs someone@example.com "Their Name"
import { randomBytes } from "node:crypto";
import pg from "pg";

const [email, name = "Test User"] = process.argv.slice(2);
if (!email || !process.env.DATABASE_URL || process.env.DATABASE_URL.includes("neon.tech")) {
  console.error("Usage: DATABASE_URL=<local database> node scripts/dev-login.mjs <email> [name]");
  process.exit(1);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const user = await client.query(
  `INSERT INTO users (email, name, "emailVerified") VALUES ($1, $2, now())
   ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
  [email.toLowerCase(), name],
);
const token = randomBytes(24).toString("hex");
await client.query(
  `INSERT INTO sessions ("userId", expires, "sessionToken") VALUES ($1, now() + interval '30 days', $2)`,
  [user.rows[0].id, token],
);
await client.end();
console.log(`authjs.session-token=${token}`);
