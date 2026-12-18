import { describe, expect, it } from 'vitest';
import { createRedisRateLimitStore } from '../../src/server/rate-limit-store.ts';
import { redisClient } from '../../src/server/redis.ts';

describe('shared rate-limit store adapter', () => {
  it.skipIf(redisClient.isConfigured())('increments, decrements and resets an isolated local test counter', async () => {
    const store = createRedisRateLimitStore('unit-' + crypto.randomUUID());
    const key = '127.0.0.1';
    store.init({ windowMs: 10_000 });

    const first = await store.increment(key);
    const second = await store.increment(key);
    expect(first.totalHits).toBe(1);
    expect(second.totalHits).toBe(2);
    expect(second.resetTime.getTime()).toBeGreaterThan(Date.now());

    await store.decrement(key);
    const afterDecrement = await store.increment(key);
    expect(afterDecrement.totalHits).toBe(2);

    await store.resetKey(key);
    const afterReset = await store.increment(key);
    expect(afterReset.totalHits).toBe(1);
    await store.resetKey(key);
  });
});
