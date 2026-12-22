import { background } from "@/lib/background";
import { getDb } from "@/lib/db";
import { enforceSameOrigin, handle, ok, readBody } from "@/lib/http";
import { notifyRemoval } from "@/lib/notify";
import { removeSchema } from "@/lib/schemas";
import { requireCommittee } from "@/lib/session";
import { syncTicket } from "@/lib/sheet";
import { removeListing } from "@/lib/tickets-repo";

/** Takes a listing off the board and cancels its open deals. A completed sale stays on record. */
export const POST = (request: Request) =>
  handle(async () => {
    enforceSameOrigin(request);
    const user = await requireCommittee();
    const { ticketId } = await readBody(request, removeSchema);
    const db = getDb();
    const cancelled = await removeListing(db, ticketId, `committee:${user.email}`);
    background(async () => {
      await syncTicket(db, ticketId);
      await notifyRemoval(db, ticketId, cancelled);
    });
    return ok({ done: true });
  });
