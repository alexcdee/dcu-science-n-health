import { getDb } from "@/lib/db";
import { enforceRateLimit, handle, HttpError, ok } from "@/lib/http";
import { deleteByTokenHash } from "@/lib/posts-repo";
import { hashToken, isTokenShape } from "@/lib/tokens";

export const DELETE = (request: Request, { params }: { params: Promise<{ token: string }> }) =>
  handle(async () => {
    await enforceRateLimit(request, "manage");
    const { token } = await params;
    if (!isTokenShape(token) || !(await deleteByTokenHash(getDb(), hashToken(token)))) {
      throw new HttpError(404, "That post no longer exists.");
    }
    return ok({ deleted: true });
  });
