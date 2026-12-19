import { background } from "@/lib/background";
import { getDb } from "@/lib/db";
import { act } from "@/lib/deals-repo";
import { enforceKeyLimit, enforceSameOrigin, handle, ok, privateKey, readBody, requireUuid } from "@/lib/http";
import { notifyAgreement } from "@/lib/notify";
import { actionSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/session";
import { syncTicket } from "@/lib/sheet";

export const POST = (request: Request, context: { params: Promise<{ id: string }> }) =>
  handle(async () => {
    enforceSameOrigin(request);
    const user = await requireUser();
    await enforceKeyLimit("action", privateKey(user.id));
    const dealId = requireUuid((await context.params).id);
    const { action } = await readBody(request, actionSchema);
    const db = getDb();
    const result = await act(db, dealId, user.id, action);
    background(async () => {
      await syncTicket(db, result.ticketId);
      if (result.agreementReached) await notifyAgreement(db, dealId);
    });
    return ok({ status: result.status });
  });
