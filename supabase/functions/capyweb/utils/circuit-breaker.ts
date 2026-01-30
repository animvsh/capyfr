/**
 * Circuit Breaker - Prevents cascading failures by failing fast
 * 
 * States:
 * - CLOSED: Normal operation, requests pass through
 * - OPEN: Failing fast, no requests allowed
 * - HALF-OPEN: Testing if service recovered
 */

import type { CircuitBreakerConfig, CircuitBreakerState, CircuitState } from '../types/index.ts';
import { createLogger } from './logger.ts';

const logger = createLogger('circuit-breaker');

const DEFAULT_CONFIG: CircuitBreakerConfig = {
  failureThreshold: 5,
  successThreshold: 2,
  timeout: 30000, // 30 seconds
  monitorInterval: 5000,
};

export class CircuitBreaker {
  private state: CircuitBreakerState;
  private config: CircuitBreakerConfig;
  private name: string;

  constructor(name: string, config: Partial<CircuitBreakerConfig> = {}) {
    this.name = name;
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.state = {
      state: 'closed',
      failures: 0,
      successes: 0,
    };
  }

  private transition(newState: CircuitState): void {
    const oldState = this.state.state;
    this.state.state = newState;
    
    logger.info(`Circuit ${this.name} transitioned`, {
      from: oldState,
      to: newState,
      failures: this.state.failures,
      successes: this.state.successes,
    });

    // Reset counters on state change
    if (newState === 'half-open') {
      this.state.successes = 0;
    } else if (newState === 'closed') {
      this.state.failures = 0;
      this.state.successes = 0;
    }
  }

  private checkTimeout(): void {
    if (
      this.state.state === 'open' &&
      this.state.nextRetry &&
      Date.now() >= this.state.nextRetry.getTime()
    ) {
      this.transition('half-open');
    }
  }

  isOpen(): boolean {
    this.checkTimeout();
    return this.state.state === 'open';
  }

  getState(): CircuitBreakerState {
    this.checkTimeout();
    return { ...this.state };
  }

  /**
   * Execute a function through the circuit breaker
   */
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    this.checkTimeout();

    if (this.state.state === 'open') {
      throw new CircuitOpenError(
        `Circuit ${this.name} is open. Next retry at ${this.state.nextRetry?.toISOString()}`
      );
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  /**
   * Record a successful operation
   */
  onSuccess(): void {
    // Check if we should transition to half-open first
    this.checkTimeout();
    
    this.state.lastSuccess = new Date();
    this.state.successes++;

    if (this.state.state === 'half-open') {
      if (this.state.successes >= this.config.successThreshold) {
        this.transition('closed');
      }
    } else {
      // Reset failure count on success in closed state
      this.state.failures = 0;
    }
  }

  /**
   * Record a failed operation
   */
  onFailure(): void {
    // Check if we should transition to half-open first
    this.checkTimeout();
    
    this.state.lastFailure = new Date();
    this.state.failures++;

    if (this.state.state === 'half-open') {
      // Any failure in half-open returns to open
      this.state.nextRetry = new Date(Date.now() + this.config.timeout);
      this.transition('open');
    } else if (this.state.state === 'closed') {
      if (this.state.failures >= this.config.failureThreshold) {
        this.state.nextRetry = new Date(Date.now() + this.config.timeout);
        this.transition('open');
      }
    }
  }

  /**
   * Manually reset the circuit to closed state
   */
  reset(): void {
    this.state = {
      state: 'closed',
      failures: 0,
      successes: 0,
    };
    logger.info(`Circuit ${this.name} manually reset`);
  }

  /**
   * Force the circuit open (e.g., for maintenance)
   */
  trip(): void {
    this.state.nextRetry = new Date(Date.now() + this.config.timeout);
    this.transition('open');
    logger.warn(`Circuit ${this.name} manually tripped`);
  }
}

export class CircuitOpenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CircuitOpenError';
  }
}

/**
 * Registry to manage multiple circuit breakers
 */
class CircuitBreakerRegistry {
  private breakers: Map<string, CircuitBreaker> = new Map();

  get(name: string, config?: Partial<CircuitBreakerConfig>): CircuitBreaker {
    if (!this.breakers.has(name)) {
      this.breakers.set(name, new CircuitBreaker(name, config));
    }
    return this.breakers.get(name)!;
  }

  getAll(): Map<string, CircuitBreaker> {
    return new Map(this.breakers);
  }

  getStatus(): Record<string, CircuitBreakerState> {
    const status: Record<string, CircuitBreakerState> = {};
    for (const [name, breaker] of this.breakers) {
      status[name] = breaker.getState();
    }
    return status;
  }

  resetAll(): void {
    for (const breaker of this.breakers.values()) {
      breaker.reset();
    }
  }
}

export const circuitRegistry = new CircuitBreakerRegistry();
