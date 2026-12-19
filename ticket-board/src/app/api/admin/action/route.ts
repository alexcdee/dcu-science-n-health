import { readSessionCookie } from "@/lib/admin-cookie";
import { isValidSession } from "@/lib/admin-session";
import { background } from "@/lib/background";
import { getDb } from "@/lib/db";
import { adminCancelDeal } from "@/lib/deals-repo";
import { enforceRateLimit, enforceSameOrigin, handle, HttpError, ok, readBody } from "@/lib/http";
import { adminActionSchema } from "@/lib/schemas";
import { syncTicket } from "@/lib/sheet";
import { removeListing } from "@/lib/tickets-repo";

export const POST = (request: Request) =>
  handle(async () => {
    enforceSameOrigin(request);
    await enforceRateLimit(request, "admin");
    if (!isValidSession(readSessionCookie(request))) {
      throw new HttpError(401, "Please sign in again.");
    }
    const { kind, id } = await readBody(request, adminActionSchema);
    const db = getDb();
    const ticketId = kind === "cancelDeal" ? await adminCancelDeal(db, id) : (await removeListing(db, id, "admin"), id);
    background(() => syncTicket(db, ticketId));
    return ok({ done: true });
  });
