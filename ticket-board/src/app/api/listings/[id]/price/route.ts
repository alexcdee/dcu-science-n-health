import { background } from "@/lib/background";
import { getDb } from "@/lib/db";
import { enforceKeyLimit, enforceSameOrigin, handle, ok, privateKey, readBody, requireUuid } from "@/lib/http";
import { priceSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/session";
import { syncTicket } from "@/lib/sheet";
import { setAskingPrice } from "@/lib/tickets-repo";

export const POST = (request: Request, context: { params: Promise<{ id: string }> }) =>
  handle(async () => {
    enforceSameOrigin(request);
    const user = await requireUser();
    await enforceKeyLimit("action", privateKey(user.id));
    const ticketId = requireUuid((await context.params).id);
    const { askingPrice } = await readBody(request, priceSchema);
    const db = getDb();
    await setAskingPrice(db, ticketId, user.id, askingPrice);
    background(() => syncTicket(db, ticketId));
    return ok({ done: true });
  });
