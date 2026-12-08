import { getDb } from "@/lib/db";
import {
  enforceHuman,
  enforceRateLimit,
  handle,
  HttpError,
  ok,
  readBody,
  requireUuid,
} from "@/lib/http";
import { revealContact } from "@/lib/posts-repo";
import { revealSchema } from "@/lib/schemas";

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(async () => {
    await enforceRateLimit(request, "reveal");
    const id = requireUuid((await params).id);
    const { turnstileToken } = await readBody(request, revealSchema);
    await enforceHuman(request, turnstileToken);

    const contact = await revealContact(getDb(), id);
    if (!contact) throw new HttpError(404, "That post no longer exists.");
    return ok({ contact });
  });
