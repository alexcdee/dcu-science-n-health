import { TURNSTILE_TEST_SECRET_KEY } from "./config";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const MAX_TOKEN_LENGTH = 2048;
const TIMEOUT_MS = 8000;

const secretKey = (): string | null =>
  process.env.TURNSTILE_SECRET_KEY ||
  (process.env.NODE_ENV === "production" ? null : TURNSTILE_TEST_SECRET_KEY);

export async function verifyTurnstile(token: string, ip?: string): Promise<boolean> {
  const secret = secretKey();
  if (!secret) {
    console.error("TURNSTILE_SECRET_KEY is not set; refusing the request");
    return false;
  }
  if (!token || token.length > MAX_TOKEN_LENGTH) return false;

  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);

  try {
    const response = await fetch(VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch (error) {
    console.error("Turnstile verification failed:", (error as Error).message);
    return false;
  }
}
