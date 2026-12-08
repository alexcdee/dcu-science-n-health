import { getDb } from "@/lib/db";
import { enforceHuman, enforceRateLimit, handle, ok, readBody } from "@/lib/http";
import { createPost, listPosts } from "@/lib/posts-repo";
import { createPostSchema } from "@/lib/schemas";
import { createManageToken, hashToken } from "@/lib/tokens";

export const dynamic = "force-dynamic";

export const GET = () => handle(async () => ok(await listPosts(getDb())));

export const POST = (request: Request) =>
  handle(async () => {
    await enforceRateLimit(request, "create");
    const { type, contact, turnstileToken } = await readBody(request, createPostSchema);
    await enforceHuman(request, turnstileToken);

    const token = createManageToken();
    const post = await createPost(getDb(), { type, contact, tokenHash: hashToken(token) });
    return ok({ ...post, token });
  });
