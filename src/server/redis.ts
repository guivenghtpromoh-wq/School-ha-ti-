import { randomUUID } from 'node:crypto';
import { Redis } from '@upstash/redis';
import RedisClient from 'ioredis';

const isProduction = process.env.NODE_ENV === 'production';
const rawUpstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
const rawUpstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
const rawRedisUrl = process.env.REDIS_URL?.trim();

const isUpstashConfigured = Boolean(rawUpstashUrl && rawUpstashToken && !rawUpstashUrl.includes('placeholder.upstash.io'));
const isNativeConfigured = Boolean(rawRedisUrl && (rawRedisUrl.startsWith('redis://') || rawRedisUrl.startsWith('rediss://')));
const isConfigured = isUpstashConfigured || isNativeConfigured;

/**
 * Sanitizes Redis URLs so passwords, tokens, or credentials are NEVER logged.
 */
export function sanitizeRedisUrl(url?: string): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (parsed.password) {
      parsed.password = '***';
    }
    if (parsed.username && parsed.username !== 'default') {
      parsed.username = '***';
    }
    return parsed.toString();
  } catch {
    // If not a standard URL, mask any potential token
    return url.replace(/(:|\/\/)([^@\s]+)@/g, '$1***@');
  }
}

// In production, Redis is strictly mandatory (Fail-closed)
if (isProduction && !isConfigured) {
  const errMsg = '[FATAL] Redis est obligatoire en production (REDIS_URL ou UPSTASH_REDIS_REST_URL). Tout mécanisme mémoire local est interdit.';
  console.error(errMsg);
  if (!process.env.VITEST) {
    throw new Error(errMsg);
  }
}

/**
 * Primary Upstash REST client (when UPSTASH_REDIS_REST_URL is configured)
 */
export const redis = isUpstashConfigured
  ? new Redis({
      url: rawUpstashUrl!,
      token: rawUpstashToken!,
    })
  : new Redis({
      url: 'https://placeholder.upstash.io',
      token: 'placeholder_token',
    });

/**
 * Optional native Redis connection (when standard REDIS_URL is configured)
 */
let nativeRedisPub: RedisClient | null = null;
let nativeRedisSub: RedisClient | null = null;

if (isNativeConfigured && rawRedisUrl) {
  try {
    nativeRedisPub = new RedisClient(rawRedisUrl, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
      enableReadyCheck: true,
    });
    nativeRedisPub.on('error', () => {});

    nativeRedisSub = new RedisClient(rawRedisUrl, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
      enableReadyCheck: true,
    });
    nativeRedisSub.on('error', () => {});
  } catch (err: any) {
    console.error('[REDIS] Failed to initialize native Redis client:', err.message);
  }
}

// Resilient in-memory pub/sub & store STRICTLY for local development or non-production test suites
const memStore = new Map<string, { value: any; expiresAt?: number }>();
const memPubSub = new Map<string, Set<(message: any) => void>>();

export const redisClient = {
  isConfigured(): boolean {
    return isConfigured;
  },

  /**
   * Distributed Publish
   * In production: MUST go through real Redis. In-memory fallback is forbidden.
   */
  async publish(channel: string, message: any): Promise<number> {
    const payload = typeof message === 'string' ? message : JSON.stringify(message);

    if (isProduction && !isConfigured) {
      throw new Error('[REDIS_PRODUCTION_VIOLATION] Le Pub/Sub en mémoire est strictement interdit en production.');
    }

    if (isNativeConfigured && nativeRedisPub) {
      try {
        return await nativeRedisPub.publish(channel, payload);
      } catch (err: any) {
        console.warn(`[REDIS] Native publish error on channel '${channel}':`, err.message);
        if (isProduction) throw err;
      }
    }

    if (isUpstashConfigured) {
      try {
        await redis.publish(channel, payload);
      } catch (err: any) {
        console.warn(`[REDIS] Upstash publish error on channel '${channel}':`, err.message);
        if (isProduction) throw err;
      }
    }

    if (isProduction) throw new Error('[REDIS_PRODUCTION_VIOLATION] Aucun client Redis opérationnel pour le Pub/Sub.');

    // In local non-production environments only: fan-out to local subscribers
    if (!isProduction) {
      const subscribers = memPubSub.get(channel);
      if (subscribers) {
        subscribers.forEach((handler) => {
          try {
            handler(message);
          } catch (e: any) {
            console.error(`[REDIS] Handler error on channel '${channel}':`, e.message);
          }
        });
        return subscribers.size;
      }
    }
    return 0;
  },

  /**
   * Subscribe to messages on a specific channel.
   * Returns an unsubscribe function.
   */
  subscribe(channel: string, handler: (message: any) => void): () => void {
    if (isProduction && !isConfigured) {
      throw new Error('[REDIS_PRODUCTION_VIOLATION] La souscription en mémoire est strictement interdite en production.');
    }

    if (isNativeConfigured && nativeRedisSub) {
      nativeRedisSub.subscribe(channel).catch((err: any) => {
        console.warn(`[REDIS] Subscribe error on channel '${channel}':`, err.message);
      });
      const messageListener = (ch: string, msg: string) => {
        if (ch === channel) {
          try {
            handler(JSON.parse(msg));
          } catch {
            handler(msg);
          }
        }
      };
      nativeRedisSub.on('message', messageListener);
      return () => {
        nativeRedisSub?.removeListener('message', messageListener);
        nativeRedisSub?.unsubscribe(channel).catch(() => {});
      };
    }

    if (isProduction) throw new Error('[REDIS_PRODUCTION_VIOLATION] Le stockage Pub/Sub en mémoire est interdit en production.');

    if (!memPubSub.has(channel)) {
      memPubSub.set(channel, new Set());
    }
    memPubSub.get(channel)!.add(handler);
    return () => {
      memPubSub.get(channel)?.delete(handler);
    };
  },

  /**
   * Atomic distributed fixed-window counter for express-rate-limit.
   * Production errors propagate; no in-memory fallback is allowed there.
   */
  async incrementRateLimit(key: string, windowMs: number): Promise<{ totalHits: number; resetTime: Date }> {
    const script = `
      local count = redis.call('INCR', KEYS[1])
      if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
      local ttl = redis.call('PTTL', KEYS[1])
      return { count, ttl }
    `;

    if (isNativeConfigured && nativeRedisPub) {
      try {
        const result = await nativeRedisPub.eval(script, 1, key, String(Math.ceil(windowMs))) as [number | string, number | string];
        const ttl = Number(result[1]);
        return { totalHits: Number(result[0]), resetTime: new Date(Date.now() + (ttl >= 0 ? ttl : windowMs)) };
      } catch (err: any) {
        console.warn('[REDIS] Native rate-limit increment failed:', err.message);
        if (isProduction) throw err;
      }
    }

    if (isUpstashConfigured) {
      try {
        // Upstash eval generics are <argument tuple, result>; keep the Lua ARGV string typed correctly.
        const result = await redis.eval<string[], number[]>(script, [key], [String(Math.ceil(windowMs))]);
        const ttl = Number(result[1]);
        return { totalHits: Number(result[0]), resetTime: new Date(Date.now() + (ttl >= 0 ? ttl : windowMs)) };
      } catch (err: any) {
        console.warn('[REDIS] Upstash rate-limit increment failed:', err.message);
        if (isProduction) throw err;
      }
    }

    if (isProduction) throw new Error('[REDIS_PRODUCTION_VIOLATION] Le rate limiting en mémoire est interdit en production.');

    const now = Date.now();
    const existing = memStore.get(key);
    const active = existing && (!existing.expiresAt || existing.expiresAt > now);
    const totalHits = active ? Number(existing.value) + 1 : 1;
    const resetAt = active && existing.expiresAt ? existing.expiresAt : now + windowMs;
    memStore.set(key, { value: String(totalHits), expiresAt: resetAt });
    return { totalHits, resetTime: new Date(resetAt) };
  },

  async decrementRateLimit(key: string): Promise<void> {
    const script = `
      local current = tonumber(redis.call('GET', KEYS[1]) or '0')
      if current <= 1 then redis.call('DEL', KEYS[1]); return 0 end
      return redis.call('DECR', KEYS[1])
    `;

    if (isNativeConfigured && nativeRedisPub) {
      try {
        await nativeRedisPub.eval(script, 1, key);
        return;
      } catch (err: any) {
        console.warn('[REDIS] Native rate-limit decrement failed:', err.message);
        if (isProduction) throw err;
      }
    }

    if (isUpstashConfigured) {
      try {
        await redis.eval(script, [key], []);
        return;
      } catch (err: any) {
        console.warn('[REDIS] Upstash rate-limit decrement failed:', err.message);
        if (isProduction) throw err;
      }
    }

    if (isProduction) throw new Error('[REDIS_PRODUCTION_VIOLATION] Le compteur mémoire est interdit en production.');

    const existing = memStore.get(key);
    if (!existing) return;
    const current = Number(existing.value);
    if (!Number.isFinite(current) || current <= 1) memStore.delete(key);
    else memStore.set(key, { ...existing, value: String(current - 1) });
  },

  /**
   * Set key-value with optional expiration (seconds)
   */
  async set(key: string, value: any, options?: { ex?: number }): Promise<void> {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);

    if (isNativeConfigured && nativeRedisPub) {
      try {
        if (options?.ex) {
          await nativeRedisPub.set(key, serialized, 'EX', options.ex);
        } else {
          await nativeRedisPub.set(key, serialized);
        }
        return;
      } catch (err: any) {
        console.warn(`[REDIS] Native set error on key '${key}':`, err.message);
        if (isProduction) throw err;
      }
    }

    if (isUpstashConfigured) {
      try {
        if (options?.ex) {
          await redis.set(key, serialized, { ex: options.ex });
        } else {
          await redis.set(key, serialized);
        }
        return;
      } catch (err: any) {
        console.warn(`[REDIS] Upstash set error on key '${key}':`, err.message);
        if (isProduction) throw err;
      }
    }

    if (isProduction) throw new Error('[REDIS_PRODUCTION_VIOLATION] Le stockage clé-valeur en mémoire est interdit en production.');

    memStore.set(key, {
      value: serialized,
      expiresAt: options?.ex ? Date.now() + options.ex * 1000 : undefined,
    });
  },

  /**
   * Get value by key
   */
  async get<T = any>(key: string): Promise<T | null> {
    if (isNativeConfigured && nativeRedisPub) {
      try {
        const res = await nativeRedisPub.get(key);
        if (res !== null && res !== undefined) {
          try {
            return JSON.parse(res);
          } catch {
            return res as unknown as T;
          }
        }
        return null;
      } catch (err: any) {
        console.warn(`[REDIS] Native get error on key '${key}':`, err.message);
        if (isProduction) throw err;
      }
    }

    if (isUpstashConfigured) {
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
        console.warn(`[REDIS] Upstash get error on key '${key}':`, err.message);
        if (isProduction) throw err;
      }
    }

    if (isProduction) throw new Error('[REDIS_PRODUCTION_VIOLATION] La lecture mémoire Redis est interdite en production.');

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
    if (isNativeConfigured && nativeRedisPub) {
      try {
        await nativeRedisPub.del(key);
        return;
      } catch (err: any) {
        console.warn(`[REDIS] Native del error on key '${key}':`, err.message);
        if (isProduction) throw err;
      }
    }

    if (isUpstashConfigured) {
      try {
        await redis.del(key);
        return;
      } catch (err: any) {
        console.warn(`[REDIS] Upstash del error on key '${key}':`, err.message);
        if (isProduction) throw err;
      }
    }

    if (isProduction) throw new Error('[REDIS_PRODUCTION_VIOLATION] La suppression mémoire Redis est interdite en production.');

    memStore.delete(key);
  },

  /**
   * Track one renewable Redis lease per WebSocket device/connection.
   * Expired leases are pruned so crashed servers cannot keep users online.
   */
  async updatePresenceConnection(userId: string, connectionId: string, ttlSeconds = 60, remove = false): Promise<number> {
    const key = `presence:connections:${userId}`;
    const now = Date.now();
    const action = connectionId ? (remove ? 'remove' : 'touch') : 'prune';
    const script = `
      redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
      if ARGV[2] == 'remove' then
        redis.call('ZREM', KEYS[1], ARGV[3])
      elseif ARGV[2] == 'touch' then
        redis.call('ZADD', KEYS[1], ARGV[4], ARGV[3])
        redis.call('EXPIRE', KEYS[1], ARGV[5])
      end
      local active = redis.call('ZCARD', KEYS[1])
      if active == 0 then redis.call('DEL', KEYS[1]) end
      return active
    `;

    if (isNativeConfigured && nativeRedisPub) {
      try {
        return Number(await nativeRedisPub.eval(script, 1, key, String(now), action, connectionId, String(now + ttlSeconds * 1000), String(ttlSeconds + 15)));
      } catch (err: any) {
        console.warn('[REDIS] Presence connection update failed:', err.message);
        if (isProduction) throw err;
      }
    }
    if (isUpstashConfigured) {
      try {
        return Number(await redis.eval<string[], number>(script, [key], [String(now), action, connectionId, String(now + ttlSeconds * 1000), String(ttlSeconds + 15)]));
      } catch (err: any) {
        console.warn('[REDIS] Presence connection update failed:', err.message);
        if (isProduction) throw err;
      }
    }
    if (isProduction) throw new Error('[REDIS_PRODUCTION_VIOLATION] Presence leases cannot fall back to memory in production.');

    const leases = (await this.get<Record<string, number>>(key)) || {};
    for (const [id, expiry] of Object.entries(leases)) if (expiry <= now) delete leases[id];
    if (action === 'remove') delete leases[connectionId];
    else if (action === 'touch') leases[connectionId] = now + ttlSeconds * 1000;
    const active = Object.keys(leases).length;
    if (active) await this.set(key, leases, { ex: ttlSeconds + 15 });
    else await this.del(key);
    return active;
  },

  async setPresence(userId: string, data: { organizationId?: string | null; role?: string; status?: string }, ttlSeconds = 60, connectionId?: string): Promise<void> {
    if (connectionId) {
      await this.updatePresenceConnection(userId, connectionId, ttlSeconds);
      await this.set(`presence:tracked:${userId}`, true, { ex: ttlSeconds + 15 });
    }
    const payload = { ...data, userId, updatedAt: Date.now() };
    await this.set(`presence:${userId}`, payload, { ex: ttlSeconds });
    await this.publish('presence:updates', { type: 'PRESENCE_UPDATE', userId, ...data });
  },

  async getPresence(userId: string): Promise<any | null> {
    if (await this.get(`presence:tracked:${userId}`)) {
      const active = await this.updatePresenceConnection(userId, '', 60, false);
      if (active === 0) {
        await this.del(`presence:tracked:${userId}`);
        await this.del(`presence:${userId}`);
        return null;
      }
    }
    return await this.get(`presence:${userId}`);
  },

  async removePresence(userId: string, connectionId?: string): Promise<boolean> {
    if (connectionId) {
      const active = await this.updatePresenceConnection(userId, connectionId, 60, true);
      if (active > 0) return true;
    } else {
      await this.del(`presence:connections:${userId}`);
    }
    await this.del(`presence:tracked:${userId}`);
    await this.del(`presence:${userId}`);
    await this.publish('presence:updates', { type: 'PRESENCE_REMOVED', userId });
    return false;
  },

  async setLastSeen(userId: string, at = new Date().toISOString()): Promise<void> {
    await this.set(`presence:lastSeen:${userId}`, at, { ex: 60 * 60 * 24 * 90 });
  },

  async getLastSeen(userId: string): Promise<string | null> {
    const value = await this.get(`presence:lastSeen:${userId}`);
    return typeof value === 'string' ? value : null;
  },

  async removePresence(userId: string): Promise<void> {
    await this.del(`presence:${userId}`);
    await this.publish('presence:updates', { type: 'PRESENCE_REMOVED', userId });
  },

  /**
   * Temporary Lock (Distributed Atomic NX)
   */
  async acquireLock(lockKey: string, ttlSeconds = 10): Promise<string | null> {
    const fullKey = `lock:${lockKey}`;
    const token = randomUUID();

    if (isNativeConfigured && nativeRedisPub) {
      try {
        const acquired = await nativeRedisPub.set(fullKey, token, 'EX', ttlSeconds, 'NX');
        return acquired ? token : null;
      } catch {
        if (isProduction) throw new Error('[REDIS_LOCK_FAILURE] Lock acquisition failed in production.');
      }
    }

    if (isUpstashConfigured) {
      try {
        const acquired = await redis.set(fullKey, token, { nx: true, ex: ttlSeconds });
        return acquired ? token : null;
      } catch {
        if (isProduction) throw new Error('[REDIS_LOCK_FAILURE] Lock acquisition failed in production.');
      }
    }

    if (isProduction) throw new Error('[REDIS_PRODUCTION_VIOLATION] Les verrous mémoire sont interdits en production.');

    const existing = memStore.get(fullKey);
    if (existing && (!existing.expiresAt || existing.expiresAt > Date.now())) return null;
    memStore.set(fullKey, { value: token, expiresAt: Date.now() + ttlSeconds * 1000 });
    return token;
  },

  async releaseLock(lockKey: string, token: string): Promise<void> {
    if (!token) return;
    const fullKey = `lock:${lockKey}`;
    const compareAndDelete = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

    if (isNativeConfigured && nativeRedisPub) {
      try {
        await nativeRedisPub.eval(compareAndDelete, 1, fullKey, token);
        return;
      } catch {
        if (isProduction) throw new Error('[REDIS_LOCK_FAILURE] Lock release failed in production.');
      }
    }

    if (isUpstashConfigured) {
      try {
        await redis.eval(compareAndDelete, [fullKey], [token]);
        return;
      } catch {
        if (isProduction) throw new Error('[REDIS_LOCK_FAILURE] Lock release failed in production.');
      }
    }

    if (isProduction) throw new Error('[REDIS_PRODUCTION_VIOLATION] Les verrous mémoire sont interdits en production.');
    const existing = memStore.get(fullKey);
    if (existing?.value === token) memStore.delete(fullKey);
  },

  /**
   * WebRTC Multi-Instance Signaling dispatch
   */
  async sendSignaling(targetUserId: string, payload: any): Promise<void> {
    await this.publish(`signaling:${targetUserId}`, payload);
  },
};
