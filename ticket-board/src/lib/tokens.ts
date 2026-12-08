import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export const createManageToken = (): string => randomBytes(32).toString("base64url");

export const isTokenShape = (token: string): boolean => TOKEN_SHAPE.test(token);

export const hashToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

/** Constant-time comparison; hashing first makes the lengths equal. */
export const safeEqual = (a: string, b: string): boolean =>
  timingSafeEqual(Buffer.from(hashToken(a)), Buffer.from(hashToken(b)));
