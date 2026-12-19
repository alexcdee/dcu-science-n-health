import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// Generous on purpose: students on campus Wi-Fi can share one IP address.
export const LIMITS = {
  signinIp: { max: 5, seconds: 900 },
  signinEmail: { max: 3, seconds: 900 },
  listing: { max: 10, seconds: 600 },
  request: { max: 20, seconds: 600 },
  action: { max: 60, seconds: 600 },
  chat: { max: 20, seconds: 60 },
  read: { max: 90, seconds: 60 },
  decide: { max: 30, seconds: 600 },
  token: { max: 30, seconds: 600 },
  login: { max: 5, seconds: 900 },
  loginTotal: { max: 50, seconds: 3600 },
  admin: { max: 100, seconds: 600 },
} as const;

export type Bucket = keyof typeof LIMITS;

function redisFromEnv(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? new Redis({ url, token }) : null;
}

const limiters = new Map<Bucket, Ratelimit>();
const memory = new Map<string, number[]>();

function upstashLimiter(bucket: Bucket, redis: Redis): Ratelimit {
  const existing = limiters.get(bucket);
  if (existing) return existing;
  const { max, seconds } = LIMITS[bucket];
  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(max, `${seconds} s`),
    prefix: `tickets:${bucket}`,
  });
  limiters.set(bucket, limiter);
  return limiter;
}

function memoryAllow(bucket: Bucket, key: string, now = Date.now()): boolean {
  const { max, seconds } = LIMITS[bucket];
  const id = `${bucket}:${key}`;
  const recent = (memory.get(id) ?? []).filter((at) => at > now - seconds * 1000);
  const allowed = recent.length < max;
  memory.set(id, allowed ? [...recent, now] : recent);
  return allowed;
}

/** Fails closed in production: no limiter, a timeout or an error all refuse. */
export async function allowRequest(bucket: Bucket, key: string): Promise<boolean> {
  const redis = redisFromEnv();
  if (!redis) {
    if (process.env.NODE_ENV !== "production") return memoryAllow(bucket, key);
    console.error("Upstash is not configured; refusing the request");
    return false;
  }
  try {
    const result = await upstashLimiter(bucket, redis).limit(key);
    return result.success && result.reason !== "timeout";
  } catch (error) {
    console.error("Rate limiter failed:", (error as Error).message);
    return false;
  }
}

/** Upstash may delete a free database after a week without requests. */
export async function keepRedisAlive(): Promise<boolean> {
  const redis = redisFromEnv();
  if (!redis) return false;
  try {
    await redis.ping();
    return true;
  } catch (error) {
    console.error("Redis ping failed:", (error as Error).message);
    return false;
  }
}
