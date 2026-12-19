import { signIn } from "@/auth";
import { BASE_PATH } from "@/lib/config";
import {
  enforceHuman,
  enforceKeyLimit,
  enforceRateLimit,
  enforceSameOrigin,
  handle,
  HttpError,
  ok,
  privateKey,
  readBody,
} from "@/lib/http";
import { signinSchema } from "@/lib/schemas";

export const POST = (request: Request) =>
  handle(async () => {
    enforceSameOrigin(request);
    await enforceRateLimit(request, "signinIp");
    const { email, next, turnstileToken } = await readBody(request, signinSchema);
    await enforceHuman(request, turnstileToken);
    await enforceKeyLimit("signinEmail", privateKey(email));
    try {
      // With redirect:false Auth.js hands back a URL, and an error page URL means it failed.
      const result = await signIn("resend", { email, redirect: false, redirectTo: `${BASE_PATH}${next ?? ""}` });
      if (typeof result === "string" && /[?&]error=/.test(result)) throw new Error("Auth.js could not send the link");
    } catch (error) {
      console.error("Sign-in email failed:", (error as Error).message);
      throw new HttpError(502, "We could not send the email. Please try again soon.");
    }
    // The same answer for every address, so this cannot be used to probe who has an account.
    return ok({ sent: true });
  });
