import { getDb } from "@/lib/db";
import { requestTicket } from "@/lib/deals-repo";
import {
  enforceHuman,
  enforceKeyLimit,
  enforceSameOrigin,
  handle,
  ok,
  privateKey,
  readBody,
  requireUuid,
} from "@/lib/http";
import { requestSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/session";
import { requireVerification } from "@/lib/settings";
import { setUserName } from "@/lib/tickets-repo";

export const POST = (request: Request, context: { params: Promise<{ id: string }> }) =>
  handle(async () => {
    enforceSameOrigin(request);
    const user = await requireUser();
    await enforceKeyLimit("request", privateKey(user.id));
    const ticketId = requireUuid((await context.params).id);
    const { name, turnstileToken } = await readBody(request, requestSchema);
    await enforceHuman(request, turnstileToken);
    const db = getDb();
    const deal = await requestTicket(db, {
      ticketId,
      buyerId: user.id,
      requireVerification: requireVerification(),
    });
    await setUserName(db, user.id, name);
    return ok({ dealId: deal.id });
  });
