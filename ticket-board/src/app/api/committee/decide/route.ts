import { background } from "@/lib/background";
import { getDb } from "@/lib/db";
import { enforceSameOrigin, handle, ok, readBody } from "@/lib/http";
import { notifyRemoval } from "@/lib/notify";
import { decideSchema } from "@/lib/schemas";
import { requireCommittee } from "@/lib/session";
import { syncTicket } from "@/lib/sheet";
import { decideListing } from "@/lib/tickets-repo";

export const POST = (request: Request) =>
  handle(async () => {
    enforceSameOrigin(request);
    const user = await requireCommittee();
    const { ticketId, decision } = await readBody(request, decideSchema);
    const db = getDb();
    const outcome = await decideListing(db, ticketId, decision, `committee:${user.email}`);
    if (outcome.decided) {
      background(async () => {
        await syncTicket(db, ticketId);
        if (decision === "rejected") await notifyRemoval(db, ticketId, outcome.cancelled);
      });
    }
    return ok(outcome);
  });
