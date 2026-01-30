/**
 * Retry Logic - Exponential backoff with jitter
 */

import { createLogger } from './logger.ts';

const logger = createLogger('retry');

export interface RetryConfig {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  jitterFactor: number; // 0-1, amount of randomness to add
  retryOn?: (error: Error) => boolean;
}

const DEFAULT_CONFIG: RetryConfig = {
  maxAttempts: 3,
  baseDelayMs: 1000,
  maxDelayMs: 30000,
  jitterFactor: 0.3,
};

/**
 * Calculate delay with exponential backoff and jitter
 */
function calculateDelay(attempt: number, config: RetryConfig): number {
  // Exponential backoff: baseDelay * 2^attempt
  const exponentialDelay = config.baseDelayMs * Math.pow(2, attempt);
  
  // Cap at max delay
  const cappedDelay = Math.min(exponentialDelay, config.maxDelayMs);
  
  // Add jitter: ±jitterFactor * delay
  const jitter = cappedDelay * config.jitterFactor * (Math.random() * 2 - 1);
  
  return Math.max(0, Math.round(cappedDelay + jitter));
}

/**
 * Check if an error is retryable
 */
function isRetryableError(error: Error, config: RetryConfig): boolean {
  // Custom retry predicate
  if (config.retryOn) {
    return config.retryOn(error);
  }

  // Default: retry on network errors and 5xx status codes
  const message = error.message.toLowerCase();
  
  // Network errors
  if (
    message.includes('network') ||
    message.includes('timeout') ||
    message.includes('econnrefused') ||
    message.includes('econnreset') ||
    message.includes('fetch failed')
  ) {
    return true;
  }

  // HTTP 5xx errors (server errors)
  if (message.includes('500') || message.includes('502') || 
      message.includes('503') || message.includes('504')) {
    return true;
  }

  // Rate limiting (429)
  if (message.includes('429') || message.includes('rate limit')) {
    return true;
  }

  return false;
}

/**
 * Sleep for a specified duration
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Execute a function with retry logic
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  config: Partial<RetryConfig> = {},
  operationName = 'operation'
): Promise<T> {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  let lastError: Error | undefined;

  for (let attempt = 0; attempt < cfg.maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      
      const isLastAttempt = attempt === cfg.maxAttempts - 1;
      const shouldRetry = !isLastAttempt && isRetryableError(lastError, cfg);

      if (!shouldRetry) {
        logger.debug(`${operationName} failed, not retrying`, {
          attempt: attempt + 1,
          maxAttempts: cfg.maxAttempts,
          error: lastError.message,
          retryable: false,
        });
        throw lastError;
      }

      const delay = calculateDelay(attempt, cfg);
      
      logger.debug(`${operationName} failed, retrying`, {
        attempt: attempt + 1,
        maxAttempts: cfg.maxAttempts,
        error: lastError.message,
        delayMs: delay,
      });

      await sleep(delay);
    }
  }

  // Should never reach here, but TypeScript needs this
  throw lastError || new Error('Retry exhausted');
}

/**
 * Create a retry wrapper with pre-configured options
 */
export function createRetrier(config: Partial<RetryConfig> = {}) {
  return <T>(fn: () => Promise<T>, operationName?: string) => 
    withRetry(fn, config, operationName);
}

/**
 * Decorator-style retry wrapper
 */
export function retryable(config: Partial<RetryConfig> = {}) {
  return function <T extends (...args: unknown[]) => Promise<unknown>>(
    _target: unknown,
    propertyKey: string,
    descriptor: TypedPropertyDescriptor<T>
  ): TypedPropertyDescriptor<T> {
    const original = descriptor.value!;
    
    // deno-lint-ignore no-explicit-any
    descriptor.value = async function (this: any, ...args: unknown[]) {
      return withRetry(() => original.apply(this, args), config, propertyKey);
    } as T;
    
    return descriptor;
  };
}
