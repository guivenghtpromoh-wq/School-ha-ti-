import { redisClient } from './redis.ts';

/**
 * Shared fixed-window store for express-rate-limit.
 * The backing Redis counter is atomic across application instances.
 */
export function createRedisRateLimitStore(prefix: string) {
  let windowMs = 15 * 60 * 1000;
  const keyFor = (key: string) => `school-haiti:rate-limit:${prefix}:${key}`;

  return {
    init(options: { windowMs: number }) {
      windowMs = options.windowMs;
    },
    async increment(key: string) {
      return redisClient.incrementRateLimit(keyFor(key), windowMs);
    },
    async decrement(key: string) {
      await redisClient.decrementRateLimit(keyFor(key));
    },
    async resetKey(key: string) {
      await redisClient.del(keyFor(key));
    },
  };
}
