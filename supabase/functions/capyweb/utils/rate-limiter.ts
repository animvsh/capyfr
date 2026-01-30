/**
 * Rate Limiter - Token bucket algorithm with per-user limits
 * 
 * Provides:
 * - Global rate limiting
 * - Per-user rate limiting
 * - Sliding window tracking
 * - Burst handling
 */

import { RateLimitError } from './errors.ts';
import { getRateLimit, isFeatureEnabled } from './config.ts';
import { createLogger } from './logger.ts';

const logger = createLogger('rate-limiter');

/**
 * Rate limit entry for a user/IP
 */
interface RateLimitEntry {
  tokens: number;
  lastRefill: number;
  requestCount: number;
  windowStart: number;
}

/**
 * Rate limit check result
 */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
  retryAfterMs?: number;
}

class RateLimiter {
  private entries: Map<string, RateLimitEntry> = new Map();
  private globalEntry: RateLimitEntry;
  private cleanupTimer?: number;

  constructor() {
    const config = getRateLimit();
    this.globalEntry = this.createEntry(config.maxRequests);
    this.startCleanup();
  }

  private createEntry(tokens: number): RateLimitEntry {
    return {
      tokens,
      lastRefill: Date.now(),
      requestCount: 0,
      windowStart: Date.now(),
    };
  }

  private startCleanup(): void {
    // Clean up old entries every 5 minutes
    this.cleanupTimer = setInterval(() => {
      this.cleanup();
    }, 300000);
  }

  private cleanup(): void {
    const config = getRateLimit();
    const now = Date.now();
    const expireAfter = config.windowMs * 2; // Keep entries for 2 windows
    let removed = 0;

    for (const [key, entry] of this.entries) {
      if (now - entry.windowStart > expireAfter) {
        this.entries.delete(key);
        removed++;
      }
    }

    if (removed > 0) {
      logger.debug(`Rate limiter cleanup: removed ${removed} entries`);
    }
  }

  /**
   * Refill tokens based on elapsed time
   */
  private refillTokens(entry: RateLimitEntry, maxTokens: number): void {
    const config = getRateLimit();
    const now = Date.now();
    const elapsed = now - entry.lastRefill;
    
    // Check if we're in a new window
    if (now - entry.windowStart >= config.windowMs) {
      entry.tokens = maxTokens;
      entry.requestCount = 0;
      entry.windowStart = now;
      entry.lastRefill = now;
      return;
    }

    // Refill tokens based on elapsed time (sliding window)
    const refillRate = maxTokens / config.windowMs;
    const tokensToAdd = Math.floor(elapsed * refillRate);
    
    if (tokensToAdd > 0) {
      entry.tokens = Math.min(maxTokens, entry.tokens + tokensToAdd);
      entry.lastRefill = now;
    }
  }

  /**
   * Get or create an entry for a user
   */
  private getEntry(userId: string): RateLimitEntry {
    let entry = this.entries.get(userId);
    
    if (!entry) {
      const config = getRateLimit();
      entry = this.createEntry(config.maxRequestsPerUser);
      this.entries.set(userId, entry);
    }
    
    return entry;
  }

  /**
   * Check if a request should be rate limited
   */
  check(userId?: string): RateLimitResult {
    if (!isFeatureEnabled('enableRateLimiting')) {
      return {
        allowed: true,
        remaining: Infinity,
        resetAt: new Date(Date.now() + 60000),
      };
    }

    const config = getRateLimit();
    if (!config.enabled) {
      return {
        allowed: true,
        remaining: Infinity,
        resetAt: new Date(Date.now() + config.windowMs),
      };
    }

    const now = Date.now();

    // Check global limit first
    this.refillTokens(this.globalEntry, config.maxRequests);
    
    if (this.globalEntry.tokens <= 0) {
      const resetAt = new Date(this.globalEntry.windowStart + config.windowMs);
      const retryAfterMs = Math.max(0, resetAt.getTime() - now);
      
      logger.warn('Global rate limit exceeded', {
        requestCount: this.globalEntry.requestCount,
        windowMs: config.windowMs,
      });
      
      return {
        allowed: false,
        remaining: 0,
        resetAt,
        retryAfterMs,
      };
    }

    // Check per-user limit if userId provided
    if (userId) {
      const userEntry = this.getEntry(userId);
      this.refillTokens(userEntry, config.maxRequestsPerUser);
      
      if (userEntry.tokens <= 0) {
        const resetAt = new Date(userEntry.windowStart + config.windowMs);
        const retryAfterMs = Math.max(0, resetAt.getTime() - now);
        
        logger.warn('User rate limit exceeded', {
          userId,
          requestCount: userEntry.requestCount,
        });
        
        return {
          allowed: false,
          remaining: 0,
          resetAt,
          retryAfterMs,
        };
      }
    }

    // Calculate remaining (minimum of global and user)
    let remaining = this.globalEntry.tokens;
    if (userId) {
      const userEntry = this.getEntry(userId);
      remaining = Math.min(remaining, userEntry.tokens);
    }

    const resetAt = new Date(this.globalEntry.windowStart + config.windowMs);

    return {
      allowed: true,
      remaining: Math.floor(remaining),
      resetAt,
    };
  }

  /**
   * Consume a token for a request
   */
  consume(userId?: string): void {
    const config = getRateLimit();
    if (!config.enabled || !isFeatureEnabled('enableRateLimiting')) {
      return;
    }

    // Consume global token
    this.globalEntry.tokens--;
    this.globalEntry.requestCount++;

    // Consume user token if userId provided
    if (userId) {
      const userEntry = this.getEntry(userId);
      userEntry.tokens--;
      userEntry.requestCount++;
    }
  }

  /**
   * Check and consume in one operation
   */
  checkAndConsume(userId?: string): RateLimitResult {
    const result = this.check(userId);
    
    if (result.allowed) {
      this.consume(userId);
    }
    
    return result;
  }

  /**
   * Enforce rate limit, throwing if exceeded
   */
  enforce(userId?: string): void {
    const result = this.checkAndConsume(userId);
    
    if (!result.allowed) {
      throw new RateLimitError(result.retryAfterMs || 60000, {
        remaining: result.remaining,
        resetAt: result.resetAt.toISOString(),
        userId,
      });
    }
  }

  /**
   * Get rate limit headers for response
   */
  getHeaders(result: RateLimitResult): Record<string, string> {
    const config = getRateLimit();
    
    return {
      'X-RateLimit-Limit': config.maxRequestsPerUser.toString(),
      'X-RateLimit-Remaining': Math.max(0, result.remaining).toString(),
      'X-RateLimit-Reset': Math.ceil(result.resetAt.getTime() / 1000).toString(),
      ...(result.retryAfterMs && { 
        'Retry-After': Math.ceil(result.retryAfterMs / 1000).toString() 
      }),
    };
  }

  /**
   * Get current status
   */
  getStatus(): {
    global: { tokens: number; requestCount: number; windowStart: Date };
    entries: number;
    config: ReturnType<typeof getRateLimit>;
  } {
    return {
      global: {
        tokens: Math.floor(this.globalEntry.tokens),
        requestCount: this.globalEntry.requestCount,
        windowStart: new Date(this.globalEntry.windowStart),
      },
      entries: this.entries.size,
      config: getRateLimit(),
    };
  }

  /**
   * Reset rate limits (for testing)
   */
  reset(): void {
    const config = getRateLimit();
    this.globalEntry = this.createEntry(config.maxRequests);
    this.entries.clear();
    logger.info('Rate limiter reset');
  }

  /**
   * Stop cleanup timer
   */
  destroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
    }
  }
}

// Singleton instance
export const rateLimiter = new RateLimiter();

/**
 * Extract user identifier from request
 */
export function getUserId(req: Request): string {
  // Try to get user ID from various sources
  
  // 1. API key from header
  const apiKey = req.headers.get('x-api-key');
  if (apiKey) {
    return `key:${apiKey.slice(0, 8)}`;
  }
  
  // 2. Authorization header (extract user from JWT, etc.)
  const auth = req.headers.get('authorization');
  if (auth) {
    // Just hash the auth header for rate limiting
    return `auth:${simpleHash(auth)}`;
  }
  
  // 3. X-Forwarded-For header
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const ip = forwarded.split(',')[0].trim();
    return `ip:${ip}`;
  }
  
  // 4. X-Real-IP header
  const realIp = req.headers.get('x-real-ip');
  if (realIp) {
    return `ip:${realIp}`;
  }
  
  // 5. Client fingerprint
  const fingerprint = req.headers.get('x-client-info');
  if (fingerprint) {
    return `fp:${simpleHash(fingerprint)}`;
  }
  
  // Default: anonymous
  return 'anonymous';
}

/**
 * Simple hash for rate limiting keys
 */
function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash).toString(36);
}
