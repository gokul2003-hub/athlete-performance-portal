/**
 * Rate limiting with a swappable interface (in-memory now; Redis in production).
 */
export interface RateLimiter {
  hit(
    key: string,
    limit: number,
    windowMs: number
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }>;
  /**
   * Release one previously-recorded hit (e.g. the provider send failed AFTER
   * the hit was counted) so a failure does not burn the caller's quota.
   * Optional; default no-op.
   */
  release?(key: string): void | Promise<void>;
}

type Bucket = { hits: number[] };

export class InMemoryRateLimiter implements RateLimiter {
  private buckets = new Map<string, Bucket>();
  private lastSweep = Date.now();

  async hit(
    key: string,
    limit: number,
    windowMs: number
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
    const now = Date.now();
    this.sweep(now);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { hits: [] };
      this.buckets.set(key, bucket);
    }
    const cutoff = now - windowMs;
    bucket.hits = bucket.hits.filter((t) => t > cutoff);
    if (bucket.hits.length >= limit) {
      const oldest = bucket.hits[0] ?? now;
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
      };
    }
    bucket.hits.push(now);
    return { allowed: true, remaining: limit - bucket.hits.length, retryAfterSeconds: 0 };
  }

  /** Release one previously-recorded hit (pop the newest), if present. */
  release(key: string): void {
    const bucket = this.buckets.get(key);
    if (bucket && bucket.hits.length > 0) bucket.hits.pop();
  }

  private sweep(now: number): void {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [key, bucket] of this.buckets) {
      if (bucket.hits.length === 0 || now - (bucket.hits[bucket.hits.length - 1] ?? 0) > 10 * 60_000) {
        this.buckets.delete(key);
      }
    }
  }

  /** Test helper. */
  reset(): void {
    this.buckets.clear();
    this.lastSweep = Date.now();
  }
}

/** Process-wide limiter. Swap implementation here to back it with Redis. */
export const rateLimiter: RateLimiter = new InMemoryRateLimiter();

/** Convenience: enforce a limit or throw ApiError(429). */
export async function enforceRateLimit(
  limiter: RateLimiter,
  key: string,
  limit: number,
  windowMs: number
): Promise<void> {
  const { ApiError, ERROR_CODES } = await import("./errors");
  const result = await limiter.hit(key, limit, windowMs);
  if (!result.allowed) {
    throw new ApiError(
      429,
      ERROR_CODES.RATE_LIMITED,
      `Too many requests. Please try again in ${result.retryAfterSeconds} seconds.`,
      { retryAfterSeconds: result.retryAfterSeconds }
    );
  }
}

/** Release a previously-recorded hit; never throws (best-effort cleanup). */
export async function releaseRateLimit(limiter: RateLimiter, key: string): Promise<void> {
  try {
    await limiter.release?.(key);
  } catch {
    // ignore — refunding quota is best-effort
  }
}
