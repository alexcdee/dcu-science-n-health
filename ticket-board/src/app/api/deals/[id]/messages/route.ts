import { publishMessage } from "@/lib/ably";
import { background } from "@/lib/background";
import { listMessages, loadForParty, markSeen, postMessage } from "@/lib/chat-repo";
import { getDb } from "@/lib/db";
import {
  enforceKeyLimit,
  enforceSameOrigin,
  handle,
  ok,
  privateKey,
  readBody,
  requireUuid,
} from "@/lib/http";
import { notifyNewMessage } from "@/lib/notify";
import { messageSchema } from "@/lib/schemas";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

/** History and the 5 second polling fallback. Each call also counts as "the person is here". */
export const GET = (request: Request, context: Context) =>
  handle(async () => {
    const user = await requireUser();
    await enforceKeyLimit("read", privateKey(user.id));
    const dealId = requireUuid((await context.params).id);
    const since = new URL(request.url).searchParams.get("since");
    if (since && Number.isNaN(Date.parse(since))) return ok({ messages: [] });
    const db = getDb();
    const { deal, role } = await loadForParty(db, dealId, user.id);
    await markSeen(db, dealId, role);
    return ok({ messages: await listMessages(db, deal, since ?? undefined), status: deal.status });
  });

export const POST = (request: Request, context: Context) =>
  handle(async () => {
    enforceSameOrigin(request);
    const user = await requireUser();
    await enforceKeyLimit("chat", privateKey(user.id));
    const dealId = requireUuid((await context.params).id);
    const { body } = await readBody(request, messageSchema);
    const db = getDb();
    const { message, role } = await postMessage(db, dealId, user.id, body);
    await markSeen(db, dealId, role);
    await publishMessage(dealId, message);
    background(() => notifyNewMessage(db, dealId, role));
    return ok({ message });
  });
