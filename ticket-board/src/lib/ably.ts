import { createHttpClient } from "@ably/pubsub-server";
import type { ChatMessage } from "./chat-repo";

export const ablyConfigured = () => !!process.env.ABLY_API_KEY;
export const dealChannel = (dealId: string) => `deal:${dealId}`;

const rest = () => createHttpClient({ key: process.env.ABLY_API_KEY, httpRequestTimeout: 4000 });

/** Best effort: the message is already saved, and clients re-sync from the database anyway. */
export async function publishMessage(dealId: string, message: ChatMessage): Promise<void> {
  if (!ablyConfigured()) return;
  try {
    await rest().channels.get(dealChannel(dealId)).publish("message", message);
  } catch (error) {
    console.error("Ably publish failed:", (error as Error).message);
  }
}

/** One hour, this deal's channel only, and subscribe only: sending goes through our API. */
export function createChatToken(dealId: string, userId: string) {
  return rest().auth.createTokenRequest({
    clientId: userId,
    capability: { [dealChannel(dealId)]: ["subscribe"] },
    ttl: 60 * 60 * 1000,
  });
}
