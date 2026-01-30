/**
 * Structured Logger - Production-grade logging with tracing support
 */

import type { LogLevel, LogEntry } from '../types/index.ts';

interface LoggerConfig {
  level: LogLevel;
  component: string;
  traceId?: string;
}

const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

class Logger {
  private config: LoggerConfig;
  private static globalTraceId?: string;

  constructor(config: Partial<LoggerConfig> = {}) {
    let logLevel: LogLevel = 'info';
    try {
      const envLevel = Deno.env.get('LOG_LEVEL') as LogLevel;
      if (envLevel && LOG_LEVELS[envLevel] !== undefined) {
        logLevel = envLevel;
      }
    } catch {
      // Ignore permission errors in test environments
    }
    
    this.config = {
      level: logLevel,
      component: config.component || 'capyweb',
      traceId: config.traceId,
    };
  }

  static setGlobalTraceId(traceId: string) {
    Logger.globalTraceId = traceId;
  }

  private shouldLog(level: LogLevel): boolean {
    return LOG_LEVELS[level] >= LOG_LEVELS[this.config.level];
  }

  private formatEntry(level: LogLevel, message: string, data?: Record<string, unknown>): LogEntry {
    return {
      timestamp: new Date(),
      level,
      component: this.config.component,
      message,
      data,
      traceId: this.config.traceId || Logger.globalTraceId,
      spanId: crypto.randomUUID().slice(0, 8),
    };
  }

  private output(entry: LogEntry): void {
    const output = JSON.stringify({
      ts: entry.timestamp.toISOString(),
      level: entry.level,
      component: entry.component,
      msg: entry.message,
      ...(entry.traceId && { traceId: entry.traceId }),
      ...(entry.spanId && { spanId: entry.spanId }),
      ...(entry.data && { data: entry.data }),
    });

    switch (entry.level) {
      case 'error':
        console.error(output);
        break;
      case 'warn':
        console.warn(output);
        break;
      default:
        console.log(output);
    }
  }

  debug(message: string, data?: Record<string, unknown>): void {
    if (this.shouldLog('debug')) {
      this.output(this.formatEntry('debug', message, data));
    }
  }

  info(message: string, data?: Record<string, unknown>): void {
    if (this.shouldLog('info')) {
      this.output(this.formatEntry('info', message, data));
    }
  }

  warn(message: string, data?: Record<string, unknown>): void {
    if (this.shouldLog('warn')) {
      this.output(this.formatEntry('warn', message, data));
    }
  }

  error(message: string, error?: Error | Record<string, unknown>): void {
    if (this.shouldLog('error')) {
      const data = error instanceof Error 
        ? { error: error.message, stack: error.stack }
        : error;
      this.output(this.formatEntry('error', message, data));
    }
  }

  child(component: string): Logger {
    return new Logger({
      ...this.config,
      component: `${this.config.component}:${component}`,
    });
  }

  withTraceId(traceId: string): Logger {
    return new Logger({
      ...this.config,
      traceId,
    });
  }

  /**
   * Time an async operation and log metrics
   */
  async time<T>(
    operation: string,
    fn: () => Promise<T>,
    logData?: Record<string, unknown>
  ): Promise<T> {
    const start = performance.now();
    try {
      const result = await fn();
      const duration = performance.now() - start;
      this.info(`${operation} completed`, {
        ...logData,
        durationMs: Math.round(duration),
      });
      return result;
    } catch (error) {
      const duration = performance.now() - start;
      this.error(`${operation} failed`, {
        ...logData,
        durationMs: Math.round(duration),
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
}

// Default logger instance
export const logger = new Logger();

// Factory for component-specific loggers
export function createLogger(component: string): Logger {
  return new Logger({ component });
}

export { Logger };
