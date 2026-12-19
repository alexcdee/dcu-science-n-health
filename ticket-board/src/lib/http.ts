import { createHmac } from "node:crypto";
import { ipAddress } from "@vercel/functions";
import { z } from "zod";
import { allowRequest, type Bucket } from "./ratelimit";
import { verifyTurnstile } from "./turnstile";

const MAX_BODY_LENGTH = 10_000;
const NO_STORE = { "cache-control": "no-store" };

export const ok = <T>(data: T, headers: Record<string, string> = {}) =>
  Response.json({ success: true, data, error: null }, { headers: { ...NO_STORE, ...headers } });

export const fail = (status: number, error: string) =>
  Response.json({ success: false, data: null, error }, { status, headers: NO_STORE });

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Turns thrown errors into responses without exposing internal details. */
export async function handle(action: () => Promise<Response>): Promise<Response> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof HttpError) return fail(error.status, error.message);
    // Message only: database error details can contain contact values.
    console.error("Request failed:", (error as Error).message);
    return fail(500, "Something went wrong. Please try again.");
  }
}

export async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    throw new HttpError(415, "Send JSON.");
  }
  const text = await request.text();
  if (text.length > MAX_BODY_LENGTH) throw new HttpError(413, "Request is too large.");

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid request.");
  }
  const result = schema.safeParse(json);
  if (!result.success) throw new HttpError(400, result.error.issues[0].message);
  return result.data;
}

export async function enforceRateLimit(request: Request, bucket: Bucket): Promise<void> {
  await limit(bucket, hashIp(ipAddress(request) ?? "unknown"));
}

/** Limits one signed-in user (or any other private key such as a hashed email). */
export const enforceKeyLimit = (bucket: Bucket, key: string) => limit(bucket, key);

/** One shared counter for everybody, whatever address they come from. */
export const enforceGlobalLimit = (bucket: Bucket) => limit(bucket, "everyone");

// Redis only ever sees a keyed hash of the address. Without a private key the
// hash could be reversed by trying every address, so production refuses instead.
function hashIp(ip: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret && process.env.NODE_ENV === "production") {
    console.error("SESSION_SECRET is not set; refusing the request");
    throw new HttpError(503, "The board is not fully set up yet.");
  }
  return createHmac("sha256", secret || "local-development").update(ip).digest("base64url");
}

async function limit(bucket: Bucket, key: string): Promise<void> {
  if (!(await allowRequest(bucket, key))) {
    throw new HttpError(429, "Too many requests. Please wait a few minutes and try again.");
  }
}

export async function enforceHuman(request: Request, token: string): Promise<void> {
  if (!(await verifyTurnstile(token, ipAddress(request)))) {
    throw new HttpError(403, "The human check failed. Please try again.");
  }
}

export function enforceSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) {
    throw new HttpError(403, "Cross-site request refused.");
  }
}

/** Redis only ever sees a keyed hash, never an email address or a user id. */
export const privateKey = (value: string): string => hashIp(value.toLowerCase());

export function requireUuid(id: string): string {
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, "Not found.");
  return id;
}
