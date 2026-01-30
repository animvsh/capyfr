/**
 * Smart Caching - In-memory cache with TTL and LRU eviction
 */

import type { CacheEntry } from '../types/index.ts';
import { createLogger } from './logger.ts';

const logger = createLogger('cache');

interface CacheConfig {
  maxSize: number;
  defaultTTL: number; // milliseconds
  cleanupInterval: number;
}

const DEFAULT_CONFIG: CacheConfig = {
  maxSize: 1000,
  defaultTTL: 3600000, // 1 hour
  cleanupInterval: 60000, // 1 minute
};

export class Cache<T> {
  private store: Map<string, CacheEntry<T>> = new Map();
  private config: CacheConfig;
  private cleanupTimer?: number;
  private stats = {
    hits: 0,
    misses: 0,
    evictions: 0,
  };

  constructor(config: Partial<CacheConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.startCleanup();
  }

  private startCleanup(): void {
    this.cleanupTimer = setInterval(() => {
      this.cleanup();
    }, this.config.cleanupInterval);
  }

  private cleanup(): void {
    const now = new Date();
    let expired = 0;

    for (const [key, entry] of this.store) {
      if (entry.expiresAt < now) {
        this.store.delete(key);
        expired++;
      }
    }

    if (expired > 0) {
      logger.debug(`Cache cleanup: removed ${expired} expired entries`);
    }
  }

  private evictLRU(): void {
    // Find the entry with the oldest access (lowest hits)
    let oldestKey: string | undefined;
    let oldestAccess = Infinity;

    for (const [key, entry] of this.store) {
      // Approximate LRU using hit count and creation time
      const score = entry.hits + (Date.now() - entry.createdAt.getTime()) / 1000;
      if (score < oldestAccess) {
        oldestAccess = score;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      this.store.delete(oldestKey);
      this.stats.evictions++;
      logger.debug(`Cache evicted LRU entry: ${oldestKey}`);
    }
  }

  /**
   * Get a value from cache
   */
  get(key: string): T | undefined {
    const entry = this.store.get(key);
    
    if (!entry) {
      this.stats.misses++;
      return undefined;
    }

    if (entry.expiresAt < new Date()) {
      this.store.delete(key);
      this.stats.misses++;
      return undefined;
    }

    entry.hits++;
    this.stats.hits++;
    return entry.value;
  }

  /**
   * Set a value in cache
   */
  set(key: string, value: T, ttl?: number): void {
    // Evict if at capacity
    while (this.store.size >= this.config.maxSize) {
      this.evictLRU();
    }

    const now = new Date();
    const entry: CacheEntry<T> = {
      key,
      value,
      createdAt: now,
      expiresAt: new Date(now.getTime() + (ttl || this.config.defaultTTL)),
      hits: 0,
    };

    this.store.set(key, entry);
  }

  /**
   * Delete a value from cache
   */
  delete(key: string): boolean {
    return this.store.delete(key);
  }

  /**
   * Check if key exists in cache
   */
  has(key: string): boolean {
    const entry = this.store.get(key);
    if (!entry) return false;
    if (entry.expiresAt < new Date()) {
      this.store.delete(key);
      return false;
    }
    return true;
  }

  /**
   * Get or set a value using a factory function
   */
  async getOrSet(
    key: string,
    factory: () => Promise<T>,
    ttl?: number
  ): Promise<T> {
    const cached = this.get(key);
    if (cached !== undefined) {
      return cached;
    }

    const value = await factory();
    this.set(key, value, ttl);
    return value;
  }

  /**
   * Clear all entries
   */
  clear(): void {
    this.store.clear();
    logger.info('Cache cleared');
  }

  /**
   * Get cache statistics
   */
  getStats(): {
    size: number;
    maxSize: number;
    hits: number;
    misses: number;
    evictions: number;
    hitRate: number;
  } {
    const total = this.stats.hits + this.stats.misses;
    return {
      size: this.store.size,
      maxSize: this.config.maxSize,
      hits: this.stats.hits,
      misses: this.stats.misses,
      evictions: this.stats.evictions,
      hitRate: total > 0 ? this.stats.hits / total : 0,
    };
  }

  /**
   * Stop cleanup timer (for cleanup on shutdown)
   */
  destroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
    }
  }
}

/**
 * Generate a cache key from an object
 */
export function cacheKey(obj: Record<string, unknown>): string {
  const sorted = Object.keys(obj)
    .sort()
    .reduce((acc, key) => {
      acc[key] = obj[key];
      return acc;
    }, {} as Record<string, unknown>);
  
  return JSON.stringify(sorted);
}

// Singleton caches for different purposes
export const sourceCache = new Cache<unknown>({
  maxSize: 500,
  defaultTTL: 86400000, // 24 hours for discovered sources
});

export const leadCache = new Cache<unknown>({
  maxSize: 2000,
  defaultTTL: 3600000, // 1 hour for leads
});

export const queryCache = new Cache<unknown>({
  maxSize: 200,
  defaultTTL: 1800000, // 30 minutes for parsed queries
});
