import { reportMessage } from "@/lib/chat-repo";
import { getDb } from "@/lib/db";
import { enforceKeyLimit, enforceSameOrigin, handle, ok, privateKey, readBody, requireUuid } from "@/lib/http";
import { reportSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

export const POST = (request: Request, context: { params: Promise<{ id: string }> }) =>
  handle(async () => {
    enforceSameOrigin(request);
    const user = await requireUser();
    await enforceKeyLimit("action", privateKey(user.id));
    const dealId = requireUuid((await context.params).id);
    const { messageId } = await readBody(request, reportSchema);
    await reportMessage(getDb(), dealId, user.id, messageId);
    return ok({ reported: true });
  });
