import { createHmac, timingSafeEqual } from "node:crypto";
import { DECISION_TTL_DAYS } from "./config";
import type { Decision } from "./tickets-repo";

type Payload = { t: string; d: Decision; e: number };

function key(): string {
  const secret = process.env.AUTH_SECRET ?? "";
  if (secret.length < 16) throw new Error("AUTH_SECRET is not set");
  return secret;
}

const sign = (body: string) =>
  createHmac("sha256", key()).update(`decision.${body}`).digest("base64url");

/** Signed, expiring and tied to one listing and one answer. Single use comes from the database. */
export function createDecisionToken(ticketId: string, decision: Decision, now = Date.now()): string {
  const payload: Payload = { t: ticketId, d: decision, e: now + DECISION_TTL_DAYS * 86_400_000 };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readDecisionToken(
  token: string,
  now = Date.now(),
): { ticketId: string; decision: Decision } | null {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(body));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as Payload;
    if (payload.e <= now || !["verified", "rejected"].includes(payload.d)) return null;
    return { ticketId: payload.t, decision: payload.d };
  } catch {
    return null;
  }
}
