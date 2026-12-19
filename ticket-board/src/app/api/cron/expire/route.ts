import { getDb } from "@/lib/db";
import { expireDue } from "@/lib/deals-repo";
import { handle, HttpError, ok } from "@/lib/http";
import { keepRedisAlive } from "@/lib/ratelimit";
import { runRetention } from "@/lib/retention";
import { drainSheetQueue, syncMany } from "@/lib/sheet";
import { safeEqual } from "@/lib/tokens";

export const dynamic = "force-dynamic";

// Hobby crons run once a day, so every read also checks expiry; this is the backstop.
export const GET = (request: Request) =>
  handle(async () => {
    const secret = process.env.CRON_SECRET;
    const header = request.headers.get("authorization") ?? "";
    if (!secret) console.error("CRON_SECRET is not set; the daily clean-up is not running");
    if (!secret || !safeEqual(header, `Bearer ${secret}`)) {
      throw new HttpError(401, "Unauthorised.");
    }
    const db = getDb();
    const expired = await expireDue(db);
    await syncMany(db, expired);
    const sheet = await drainSheetQueue(db);
    const retention = await runRetention(db);
    // Leftovers of the old post board and of finished sign-ins.
    await db.query("DELETE FROM posts WHERE expires_at <= now()");
    await db.query("DELETE FROM sessions WHERE expires <= now()");
    await db.query("DELETE FROM verification_token WHERE expires <= now()");
    return ok({ expired: expired.length, sheet, retention, redis: await keepRedisAlive() });
  });
