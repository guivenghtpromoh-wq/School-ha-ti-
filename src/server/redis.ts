import { Redis } from '@upstash/redis';

const rawRedisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
const rawRedisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

const isValidHttpUrl = (str?: string) => Boolean(str && (str.startsWith('https://') || str.startsWith('http://')));
const isConfigured = Boolean(isValidHttpUrl(rawRedisUrl) && rawRedisToken);
const checkIsProduction = () => process.env.NODE_ENV === 'production';

export class RedisUnavailableError extends Error {
  constructor(operation: string, details?: string) {
    super(
      `[REDIS] Service Redis indisponible pour l’opération distribuée '${operation}'${
        details ? ` : ${details}` : ''
      }.`
    );
    this.name = 'RedisUnavailableError';
  }
}

/**
 * Real Upstash Redis Client
 * Provides distributed key-value storage, caching, rate limiting, presence, and WebRTC signaling.
 * Zero placeholder endpoints: if unconfigured or invalid URL, client is null.
 */
let redisInstance: Redis | null = null;
if (isConfigured && rawRedisUrl && rawRedisToken) {
  try {
    redisInstance = new Redis({
      url: rawRedisUrl,
      token: rawRedisToken,
    });
  } catch (err) {
    console.warn('[REDIS] Initialisation du client Upstash Redis échouée :', err);
    redisInstance = null;
  }
}

export const redis: Redis | null = redisInstance;

// In-memory fallback ONLY for local development or automated testing (Strictly prohibited in production)
const memStore = new Map<string, { value: any; expiresAt?: number }>();
const memPubSub = new Map<string, Set<(message: any) => void>>();

export const redisClient = {
  isConfigured(): boolean {
    return isConfigured && Boolean(redis);
  },

  /**
   * Distributed Publish
   * Publishes message to an Upstash Redis channel, with subscriber propagation.
   * In production, fails closed if Redis is unconfigured or unreachable.
   */
  async publish(channel: string, message: any): Promise<number> {
    const isProd = checkIsProduction();
    const payload = typeof message === 'string' ? message : JSON.stringify(message);

    if (isProd && (!isConfigured || !redis)) {
      throw new RedisUnavailableError(
        'publish',
        'Redis est obligatoire en production mais non configuré.'
      );
    }

    if (isConfigured && redis) {
      try {
        await redis.publish(channel, payload);
        return 1;
      } catch (err: any) {
        if (isProd) {
          throw new RedisUnavailableError('publish', err?.message);
        }
        console.warn(`[REDIS] Publish error on channel '${channel}':`, err);
      }
    }

    if (isProd) {
      throw new RedisUnavailableError('publish', 'Structures mémoire interdites en production.');
    }

    const subscribers = memPubSub.get(channel);
    if (subscribers) {
      subscribers.forEach((handler) => {
        try {
          handler(message);
        } catch (e) {
          console.error(`[REDIS] Handler error on channel '${channel}':`, e);
        }
      });
      return subscribers.size;
    }
    return 0;
  },

  /**
   * Distributed Subscribe
   * Subscribes to an Upstash Redis channel using a real Subscriber in production.
   * In production, fails closed if Redis is unconfigured or unreachable.
   * In test/dev, uses Redis if available, or isolated in-memory pubsub.
   */
  subscribe(channel: string, handler: (message: any) => void): () => void {
    const isProd = checkIsProduction();

    if (isProd && (!isConfigured || !redis)) {
      throw new RedisUnavailableError(
        'subscribe',
        'Redis est obligatoire en production pour les abonnements Pub/Sub distribués.'
      );
    }

    if (isConfigured && redis) {
      try {
        const sub = redis.subscribe(channel);
        sub.on('message', ({ channel: ch, message: msg }: { channel: string; message: any }) => {
          try {
            const parsed = typeof msg === 'string' ? JSON.parse(msg) : msg;
            handler(parsed);
          } catch {
            handler(msg);
          }
        });
        sub.on('error', (err: any) => {
          console.error(`[REDIS] Subscription error on channel '${channel}':`, err);
        });

        // Also register in local dispatch map for intra-node listeners
        if (!memPubSub.has(channel)) {
          memPubSub.set(channel, new Set());
        }
        memPubSub.get(channel)!.add(handler);

        return () => {
          memPubSub.get(channel)?.delete(handler);
          try {
            sub.unsubscribe([channel]).catch(() => {});
          } catch {}
        };
      } catch (err: any) {
        if (isProd) {
          throw new RedisUnavailableError('subscribe', err?.message);
        }
        console.warn(`[REDIS] Subscribe error on channel '${channel}':`, err);
      }
    }

    if (isProd) {
      throw new RedisUnavailableError('subscribe', 'Structures mémoire interdites en production.');
    }

    // In-memory fallback ONLY for tests or local dev
    if (!memPubSub.has(channel)) {
      memPubSub.set(channel, new Set());
    }
    memPubSub.get(channel)!.add(handler);
    return () => {
      memPubSub.get(channel)?.delete(handler);
    };
  },

  /**
   * Set key-value with optional expiration (seconds)
   */
  async set(key: string, value: any, options?: { ex?: number }): Promise<void> {
    const isProd = checkIsProduction();
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);

    if (isProd && (!isConfigured || !redis)) {
      throw new RedisUnavailableError('set', 'Redis est obligatoire en production.');
    }

    if (isConfigured && redis) {
      try {
        if (options?.ex) {
          await redis.set(key, serialized, { ex: options.ex });
        } else {
          await redis.set(key, serialized);
        }
        return;
      } catch (err: any) {
        if (isProd) {
          throw new RedisUnavailableError('set', err?.message);
        }
        console.warn(`[REDIS] Set error on key '${key}':`, err);
      }
    }

    if (isProd) {
      throw new RedisUnavailableError('set', 'Structures mémoire interdites en production.');
    }

    memStore.set(key, {
      value: serialized,
      expiresAt: options?.ex ? Date.now() + options.ex * 1000 : undefined,
    });
  },

  /**
   * Get value by key
   */
  async get<T = any>(key: string): Promise<T | null> {
    const isProd = checkIsProduction();
    if (isProd && (!isConfigured || !redis)) {
      throw new RedisUnavailableError('get', 'Redis est obligatoire en production.');
    }

    if (isConfigured && redis) {
      try {
        const res = await redis.get<T>(key);
        if (res !== null && res !== undefined) {
          if (typeof res === 'string') {
            try {
              return JSON.parse(res);
            } catch {
              return res as unknown as T;
            }
          }
          return res;
        }
        return null;
      } catch (err: any) {
        if (isProd) {
          throw new RedisUnavailableError('get', err?.message);
        }
        console.warn(`[REDIS] Get error on key '${key}':`, err);
      }
    }

    if (isProd) {
      throw new RedisUnavailableError('get', 'Structures mémoire interdites en production.');
    }

    const item = memStore.get(key);
    if (!item) return null;
    if (item.expiresAt && Date.now() > item.expiresAt) {
      memStore.delete(key);
      return null;
    }
    try {
      return JSON.parse(item.value);
    } catch {
      return item.value as unknown as T;
    }
  },

  /**
   * Delete key
   */
  async del(key: string): Promise<void> {
    const isProd = checkIsProduction();
    if (isProd && (!isConfigured || !redis)) {
      throw new RedisUnavailableError('del', 'Redis est obligatoire en production.');
    }

    if (isConfigured && redis) {
      try {
        await redis.del(key);
        return;
      } catch (err: any) {
        if (isProd) {
          throw new RedisUnavailableError('del', err?.message);
        }
        console.warn(`[REDIS] Del error on key '${key}':`, err);
      }
    }

    if (isProd) {
      throw new RedisUnavailableError('del', 'Structures mémoire interdites en production.');
    }

    memStore.delete(key);
  },

  /**
   * Realtime User Presence tracking with TTL heartbeat
   */
  async setPresence(
    userId: string,
    data: { organizationId?: string | null; role?: string; status?: string },
    ttlSeconds = 60
  ): Promise<void> {
    const payload = {
      ...data,
      userId,
      updatedAt: Date.now(),
    };
    await this.set(`presence:${userId}`, payload, { ex: ttlSeconds });
    await this.publish('presence:updates', { type: 'PRESENCE_UPDATE', userId, ...data });
  },

  async getPresence(userId: string): Promise<any | null> {
    return await this.get(`presence:${userId}`);
  },

  async removePresence(userId: string): Promise<void> {
    await this.del(`presence:${userId}`);
    await this.publish('presence:updates', { type: 'PRESENCE_REMOVED', userId });
  },

  /**
   * Temporary Lock (Distributed Atomic NX)
   */
  async acquireLock(lockKey: string, ttlSeconds = 10): Promise<boolean> {
    const isProd = checkIsProduction();
    const fullKey = `lock:${lockKey}`;

    if (isProd && (!isConfigured || !redis)) {
      throw new RedisUnavailableError('acquireLock', 'Redis est obligatoire en production.');
    }

    if (isConfigured && redis) {
      try {
        const acquired = await redis.set(fullKey, 'locked', { nx: true, ex: ttlSeconds });
        return Boolean(acquired);
      } catch (err: any) {
        if (isProd) {
          throw new RedisUnavailableError('acquireLock', err?.message);
        }
      }
    }

    if (isProd) {
      throw new RedisUnavailableError('acquireLock', 'Structures mémoire interdites en production.');
    }

    const existing = memStore.get(fullKey);
    if (existing && (!existing.expiresAt || existing.expiresAt > Date.now())) {
      return false;
    }
    memStore.set(fullKey, { value: 'locked', expiresAt: Date.now() + ttlSeconds * 1000 });
    return true;
  },

  async releaseLock(lockKey: string): Promise<void> {
    await this.del(`lock:${lockKey}`);
  },

  /**
   * WebRTC Multi-Instance Signaling dispatch
   */
  async sendSignaling(targetUserId: string, payload: any): Promise<void> {
    await this.publish(`signaling:${targetUserId}`, payload);
  },
};
