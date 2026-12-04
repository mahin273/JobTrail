import type { Clock } from "../clock/clock.js";
import { systemClock } from "../clock/clock.js";
import { AppError } from "../http/errors.js";

interface BucketEntry {
  count: number;
  resetAt: number;
}

export class InMemoryRateLimiter {
  private readonly buckets = new Map<string, BucketEntry>();
  private readonly clock: Clock;

  constructor(clock: Clock = systemClock) {
    this.clock = clock;
  }

  consume(key: string, limit: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
    const now = this.clock.now().getTime();
    if (this.buckets.size > 10_000) {
      for (const [k, v] of this.buckets) {
        if (v.resetAt <= now) this.buckets.delete(k);
      }
    }

    const current = this.buckets.get(key);
    if (!current || current.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }

    if (current.count >= limit) {
      const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      return { allowed: false, retryAfterSec };
    }

    current.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  }

  enforce(key: string, limit: number, windowMs: number): void {
    const res = this.consume(key, limit, windowMs);
    if (!res.allowed) {
      throw new AppError(429, "rate_limited", "Too many requests. Please try again later.", {
        retryAfter: res.retryAfterSec,
      });
    }
  }

  clear(): void {
    this.buckets.clear();
  }
}
