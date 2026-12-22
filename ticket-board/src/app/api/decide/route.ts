import { background } from "@/lib/background";
import { getDb } from "@/lib/db";
import { readDecisionToken } from "@/lib/decision-token";
import { enforceRateLimit, enforceSameOrigin, handle, HttpError, ok, readBody } from "@/lib/http";
import { notifyRemoval } from "@/lib/notify";
import { decideTokenSchema } from "@/lib/schemas";
import { currentUser } from "@/lib/session";
import { committeeNotifyEmails } from "@/lib/settings";
import { syncTicket } from "@/lib/sheet";
import { decideListing } from "@/lib/tickets-repo";

/** One-click Accept / Reject from the committee email. No login: the signed token is the key. */
export const POST = (request: Request) =>
  handle(async () => {
    enforceSameOrigin(request);
    await enforceRateLimit(request, "decide");
    const { token, by } = await readBody(request, decideTokenSchema);
    const decision = readDecisionToken(token);
    if (!decision) throw new HttpError(400, "This link is invalid or has expired.");

    // A signed-in committee member is identified by their session; otherwise they say who
    // they are, from the committee list.
    const user = await currentUser();
    const who = user?.committee ? user.email : by;
    if (!who || !committeeNotifyEmails().includes(who)) {
      throw new HttpError(400, "Choose which committee member you are.");
    }

    const db = getDb();
    const outcome = await decideListing(db, decision.ticketId, decision.decision, `committee:${who}`);
    if (outcome.decided) {
      background(async () => {
        await syncTicket(db, decision.ticketId);
        if (decision.decision === "rejected") await notifyRemoval(db, decision.ticketId, outcome.cancelled);
      });
    }
    return ok(outcome);
  });
