import { describe, expect, it } from "vitest";
import { InMemoryRateLimiter } from "@/lib/rate-limit";

describe("InMemoryRateLimiter", () => {
  it("allows up to the limit within the window", async () => {
    const limiter = new InMemoryRateLimiter();
    for (let i = 0; i < 3; i++) {
      const r = await limiter.hit("k", 3, 60_000);
      expect(r.allowed).toBe(true);
    }
    const blocked = await limiter.hit("k", 3, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.remaining).toBe(0);
  });

  it("keeps keys independent", async () => {
    const limiter = new InMemoryRateLimiter();
    await limiter.hit("a", 1, 60_000);
    const second = await limiter.hit("a", 1, 60_000);
    const other = await limiter.hit("b", 1, 60_000);
    expect(second.allowed).toBe(false);
    expect(other.allowed).toBe(true);
  });

  it("frees capacity after the window slides past", async () => {
    const limiter = new InMemoryRateLimiter();
    await limiter.hit("w", 1, 20); // 20ms window
    expect((await limiter.hit("w", 1, 20)).allowed).toBe(false);
    await new Promise((r) => setTimeout(r, 30));
    expect((await limiter.hit("w", 1, 20)).allowed).toBe(true);
  });

  it("reset() clears all buckets", async () => {
    const limiter = new InMemoryRateLimiter();
    await limiter.hit("r", 1, 60_000);
    limiter.reset();
    expect((await limiter.hit("r", 1, 60_000)).allowed).toBe(true);
  });
});
