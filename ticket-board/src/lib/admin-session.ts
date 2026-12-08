import { createHmac } from "node:crypto";
import { safeEqual } from "./tokens";

export const SESSION_COOKIE = "ticket_admin";
export const SESSION_SECONDS = 8 * 60 * 60;
const MIN_SECRET_LENGTH = 16;
const MIN_PASSWORD_LENGTH = 12;

function secrets() {
  const password = process.env.ADMIN_PASSWORD ?? "";
  const secret = process.env.SESSION_SECRET ?? "";
  const ready = password.length >= MIN_PASSWORD_LENGTH && secret.length >= MIN_SECRET_LENGTH;
  return ready ? { password, secret } : null;
}

export const isAdminConfigured = (): boolean => secrets() !== null;

export function passwordMatches(candidate: string): boolean {
  const config = secrets();
  return config !== null && safeEqual(candidate, config.password);
}

// The password is part of the signed value, so changing it ends every session.
const sign = (expires: string, config: { password: string; secret: string }) =>
  createHmac("sha256", config.secret).update(`${expires}.${config.password}`).digest("base64url");

export function createSession(now = Date.now()): string {
  const config = secrets();
  if (!config) throw new Error("Admin is not configured");
  const expires = String(now + SESSION_SECONDS * 1000);
  return `${expires}.${sign(expires, config)}`;
}

export function isValidSession(value: string | undefined, now = Date.now()): boolean {
  const config = secrets();
  if (!config || !value) return false;
  const [expires, signature] = value.split(".");
  if (!expires || !signature) return false;
  return safeEqual(signature, sign(expires, config)) && Number(expires) > now;
}
