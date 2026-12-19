import { ablyConfigured, createChatToken } from "@/lib/ably";
import { loadForParty } from "@/lib/chat-repo";
import { getDb } from "@/lib/db";
import { enforceKeyLimit, handle, ok, privateKey, requireUuid } from "@/lib/http";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Only a party to this deal gets a token, and it is good for this deal's channel alone. */
export const GET = (_request: Request, context: { params: Promise<{ id: string }> }) =>
  handle(async () => {
    const user = await requireUser();
    await enforceKeyLimit("token", privateKey(user.id));
    const dealId = requireUuid((await context.params).id);
    await loadForParty(getDb(), dealId, user.id);
    if (!ablyConfigured()) return ok({ mode: "poll" as const });
    return ok({ mode: "ably" as const, tokenRequest: await createChatToken(dealId, user.id) });
  });
