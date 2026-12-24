import Redis from 'ioredis';

interface MemoryCacheEntry {
  value: string;
  expiresAt: number;
}

class CacheAndRateStore {
  private redis: Redis | null = null;
  private redisReady = false;
  private memCache = new Map<string, MemoryCacheEntry>();
  private memCounters = new Map<string, { count: number; expiresAt: number }>();
  private memSearchBuffer = new Map<string, number>();
  private memDailySearchBuffer = new Map<string, number>();
  private memOnline = new Map<string, number>();
  private memBans = new Map<string, { reason: string; expiresAt: number | null }>();

  constructor() {
    const redisUrl = process.env['REDIS_URL']?.trim();
    if (redisUrl) {
      try {
        this.redis = new Redis(redisUrl, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
          retryStrategy: (times) => (times > 3 ? null : Math.min(times * 500, 2000)),
        });

        this.redis.on('ready', () => {
          this.redisReady = true;
        });

        this.redis.on('error', () => {
          this.redisReady = false;
        });

        this.redis.on('close', () => {
          this.redisReady = false;
        });

        this.redis.connect().catch(() => {
          this.redisReady = false;
        });
      } catch {
        this.redis = null;
        this.redisReady = false;
      }
    }
  }

  private get useRedis(): boolean {
    return Boolean(this.redis && this.redisReady);
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (this.useRedis) {
      try {
        const raw = await this.redis!.get(key);
        return raw ? (JSON.parse(raw) as T) : null;
      } catch {
        // fallback to memory
      }
    }
    const entry = this.memCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.memCache.delete(key);
      return null;
    }
    try {
      return JSON.parse(entry.value) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    const serialized = JSON.stringify(value);
    if (this.useRedis) {
      try {
        await this.redis!.set(key, serialized, 'EX', ttlSeconds);
        return;
      } catch {
        // fallback to memory
      }
    }
    this.memCache.set(key, {
      value: serialized,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
    // Bounded memory protection
    if (this.memCache.size > 500) {
      const oldestKey = this.memCache.keys().next().value;
      if (oldestKey) this.memCache.delete(oldestKey);
    }
  }

  async invalidateKeys(...keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    if (this.useRedis) {
      try {
        await this.redis!.del(...keys);
      } catch {
        // ignore
      }
    }
    for (const k of keys) {
      this.memCache.delete(k);
    }
  }

  /**
   * Fixed-window Redis rate limiter with automatic in-memory fallback.
   */
  async incrementRateLimit(
    key: string,
    windowSeconds: number,
  ): Promise<{ count: number; ttlRemaining: number }> {
    if (this.useRedis) {
      try {
        const count = await this.redis!.incr(key);
        if (count === 1) {
          await this.redis!.expire(key, windowSeconds);
        }
        const ttl = await this.redis!.ttl(key);
        return { count, ttlRemaining: ttl > 0 ? ttl : windowSeconds };
      } catch {
        // fallback to memory
      }
    }

    const now = Date.now();
    const existing = this.memCounters.get(key);
    if (!existing || now > existing.expiresAt) {
      this.memCounters.set(key, { count: 1, expiresAt: now + windowSeconds * 1000 });
      return { count: 1, ttlRemaining: windowSeconds };
    }

    existing.count += 1;
    const ttlRemaining = Math.max(1, Math.ceil((existing.expiresAt - now) / 1000));
    return { count: existing.count, ttlRemaining };
  }

  /**
   * Non-blocking search counter buffer: increments Redis hash / memory map without writing DB per hit.
   */
  async bufferPhoneSearch(canonicalPhone: string, todayIso: string): Promise<number> {
    if (this.useRedis) {
      try {
        const pending = await this.redis!.hincrby('searches:buffer', canonicalPhone, 1);
        await this.redis!.hincrby('searches:daily:buffer', todayIso, 1);
        return pending;
      } catch {
        // fallback to memory
      }
    }
    const next = (this.memSearchBuffer.get(canonicalPhone) ?? 0) + 1;
    this.memSearchBuffer.set(canonicalPhone, next);
    this.memDailySearchBuffer.set(todayIso, (this.memDailySearchBuffer.get(todayIso) ?? 0) + 1);
    return next;
  }

  async getPendingSearchCount(canonicalPhone: string): Promise<number> {
    if (this.useRedis) {
      try {
        const val = await this.redis!.hget('searches:buffer', canonicalPhone);
        return val ? Number(val) : 0;
      } catch {
        // fallback
      }
    }
    return this.memSearchBuffer.get(canonicalPhone) ?? 0;
  }

  async drainSearchBuffers(): Promise<{
    phones: Array<{ phone: string; delta: number }>;
    daily: Array<{ date: string; delta: number }>;
  }> {
    const phones: Array<{ phone: string; delta: number }> = [];
    const daily: Array<{ date: string; delta: number }> = [];

    if (this.useRedis) {
      try {
        const rawPhones = await this.redis!.hgetall('searches:buffer');
        if (rawPhones && Object.keys(rawPhones).length > 0) {
          await this.redis!.del('searches:buffer');
          for (const [phone, val] of Object.entries(rawPhones)) {
            const delta = Number(val);
            if (delta > 0) phones.push({ phone, delta });
          }
        }
        const rawDaily = await this.redis!.hgetall('searches:daily:buffer');
        if (rawDaily && Object.keys(rawDaily).length > 0) {
          await this.redis!.del('searches:daily:buffer');
          for (const [date, val] of Object.entries(rawDaily)) {
            const delta = Number(val);
            if (delta > 0) daily.push({ date, delta });
          }
        }
        return { phones, daily };
      } catch {
        // fallback to memory
      }
    }

    for (const [phone, delta] of this.memSearchBuffer.entries()) {
      if (delta > 0) phones.push({ phone, delta });
    }
    this.memSearchBuffer.clear();

    for (const [date, delta] of this.memDailySearchBuffer.entries()) {
      if (delta > 0) daily.push({ date, delta });
    }
    this.memDailySearchBuffer.clear();

    return { phones, daily };
  }

  /**
   * Track active human visitors in a 5-minute sliding window (Redis ZSET + memory fallback).
   */
  async trackOnlineVisitor(visitorId: string): Promise<void> {
    const now = Date.now();
    const cutoff = now - 5 * 60 * 1000;
    if (this.useRedis) {
      try {
        await this.redis!.zadd('analytics:online', now, visitorId);
        await this.redis!.zremrangebyscore('analytics:online', 0, cutoff);
        await this.redis!.expire('analytics:online', 600);
        return;
      } catch {
        // fallback to memory
      }
    }
    this.memOnline.set(visitorId, now);
    if (this.memOnline.size > 2000) {
      for (const [k, ts] of this.memOnline.entries()) {
        if (ts < cutoff) this.memOnline.delete(k);
      }
    }
  }

  async getOnlineVisitorCount(): Promise<number> {
    const cutoff = Date.now() - 5 * 60 * 1000;
    if (this.useRedis) {
      try {
        await this.redis!.zremrangebyscore('analytics:online', 0, cutoff);
        return await this.redis!.zcard('analytics:online');
      } catch {
        // fallback to memory
      }
    }
    let count = 0;
    for (const [k, ts] of this.memOnline.entries()) {
      if (ts < cutoff) {
        this.memOnline.delete(k);
      } else {
        count += 1;
      }
    }
    return count;
  }

  async setIpBan(ipHash: string, reason: string, ttlSeconds: number | null): Promise<void> {
    const key = `ban:ip:${ipHash}`;
    if (this.useRedis) {
      try {
        if (ttlSeconds && ttlSeconds > 0) {
          await this.redis!.set(key, reason, 'EX', ttlSeconds);
        } else {
          await this.redis!.set(key, reason, 'EX', 86400 * 30);
        }
        return;
      } catch {
        // fallback
      }
    }
    this.memBans.set(ipHash, {
      reason,
      expiresAt: ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null,
    });
  }

  async getIpBan(ipHash: string): Promise<string | null> {
    const key = `ban:ip:${ipHash}`;
    if (this.useRedis) {
      try {
        return await this.redis!.get(key);
      } catch {
        // fallback
      }
    }
    const entry = this.memBans.get(ipHash);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.memBans.delete(ipHash);
      return null;
    }
    return entry.reason;
  }

  async clearIpBan(ipHash: string): Promise<void> {
    const key = `ban:ip:${ipHash}`;
    if (this.useRedis) {
      try {
        await this.redis!.del(key);
      } catch {
        // ignore
      }
    }
    this.memBans.delete(ipHash);
  }
}

export const cacheStore = new CacheAndRateStore();
