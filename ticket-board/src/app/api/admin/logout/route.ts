import { sessionCookie } from "@/lib/admin-cookie";
import { enforceSameOrigin, handle, ok } from "@/lib/http";

export const POST = (request: Request) =>
  handle(async () => {
    enforceSameOrigin(request);
    return ok({ signedIn: false }, { "set-cookie": sessionCookie("", 0) });
  });
