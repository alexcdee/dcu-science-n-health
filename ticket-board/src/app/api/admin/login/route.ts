import { sessionCookie } from "@/lib/admin-cookie";
import { createSession, passwordMatches, SESSION_SECONDS } from "@/lib/admin-session";
import {
  enforceGlobalLimit,
  enforceRateLimit,
  enforceSameOrigin,
  handle,
  HttpError,
  ok,
  readBody,
} from "@/lib/http";
import { loginSchema } from "@/lib/schemas";

export const POST = (request: Request) =>
  handle(async () => {
    enforceSameOrigin(request);
    await enforceRateLimit(request, "login");
    // Caps guessing spread across many addresses.
    await enforceGlobalLimit("loginTotal");
    const { password } = await readBody(request, loginSchema);
    if (!passwordMatches(password)) throw new HttpError(401, "Wrong password.");

    return ok(
      { signedIn: true },
      { "set-cookie": sessionCookie(createSession(), SESSION_SECONDS) },
    );
  });
