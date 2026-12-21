import { redisClient } from './redis.ts';

/**
 * Shared fixed-window store for express-rate-limit.
 * The backing Redis counter is atomic across application instances.
 */
export function createRedisRateLimitStore(prefix: string) {
  let windowMs = 15 * 60 * 1000;
  const storePrefix = `school-haiti:rate-limit:${prefix}:`;
  const keyFor = (key: string) => `${storePrefix}${key}`;

  return {
    // express-rate-limit uses this identifier to distinguish independent stores on the same request.
    // Without it, every plain-object store is treated as the same store and layered limiters trigger ERR_ERL_DOUBLE_COUNT.
    prefix: storePrefix,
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
