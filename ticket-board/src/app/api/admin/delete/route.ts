import { readSessionCookie } from "@/lib/admin-cookie";
import { isValidSession } from "@/lib/admin-session";
import { getDb } from "@/lib/db";
import { enforceRateLimit, enforceSameOrigin, handle, HttpError, ok, readBody } from "@/lib/http";
import { deleteInterest, deletePost } from "@/lib/posts-repo";
import { adminDeleteSchema } from "@/lib/schemas";

export const POST = (request: Request) =>
  handle(async () => {
    enforceSameOrigin(request);
    await enforceRateLimit(request, "admin");
    if (!isValidSession(readSessionCookie(request))) {
      throw new HttpError(401, "Please sign in again.");
    }
    const { kind, id } = await readBody(request, adminDeleteSchema);
    const remove = kind === "post" ? deletePost : deleteInterest;
    if (!(await remove(getDb(), id))) throw new HttpError(404, "Already deleted.");
    return ok({ deleted: true });
  });
