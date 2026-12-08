import { getDb } from "@/lib/db";
import { handle, HttpError, ok } from "@/lib/http";
import { deleteExpired } from "@/lib/posts-repo";
import { keepRedisAlive } from "@/lib/ratelimit";
import { safeEqual } from "@/lib/tokens";

export const dynamic = "force-dynamic";

export const GET = (request: Request) =>
  handle(async () => {
    const secret = process.env.CRON_SECRET;
    const header = request.headers.get("authorization") ?? "";
    if (!secret) console.error("CRON_SECRET is not set; expired posts are not being deleted");
    if (!secret || !safeEqual(header, `Bearer ${secret}`)) {
      throw new HttpError(401, "Unauthorised.");
    }
    const [deleted, redis] = await Promise.all([deleteExpired(getDb()), keepRedisAlive()]);
    return ok({ deleted, redis });
  });
