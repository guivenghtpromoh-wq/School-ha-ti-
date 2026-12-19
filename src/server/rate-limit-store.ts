import { redisClient } from './redis.ts';

/**
 * Shared fixed-window store for express-rate-limit.
 * The backing Redis counter is atomic across application instances.
 */
export function createRedisRateLimitStore(prefix: string) {
  let windowMs = 15 * 60 * 1000;
  // express-rate-limit uses Store.prefix when validating that independently
  // configured limiters do not count the same request against one shared key.
  // Expose the same namespace used by keyFor so stacked limits remain distinct.
  const storePrefix = `school-haiti:rate-limit:${prefix}:`;
  const keyFor = (key: string) => `${storePrefix}${key}`;

  return {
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
