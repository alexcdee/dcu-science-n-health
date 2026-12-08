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
import { addInterest } from "@/lib/posts-repo";
import { interestSchema } from "@/lib/schemas";

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(async () => {
    await enforceRateLimit(request, "interest");
    const id = requireUuid((await params).id);
    const { contact, turnstileToken } = await readBody(request, interestSchema);
    await enforceHuman(request, turnstileToken);

    if (!(await addInterest(getDb(), id, contact))) {
      throw new HttpError(404, "That post no longer exists.");
    }
    return ok({ registered: true });
  });
