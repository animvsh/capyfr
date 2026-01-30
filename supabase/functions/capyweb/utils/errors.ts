/**
 * Custom Error Classes - Production-grade error handling
 * 
 * Provides:
 * - Typed error classes for different failure modes
 * - Error codes for programmatic handling
 * - User-friendly messages
 * - Stack trace preservation
 */

/**
 * Error codes for different failure modes
 */
export enum ErrorCode {
  // Request errors (4xx)
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  INVALID_QUERY = 'INVALID_QUERY',
  INVALID_PARAMETER = 'INVALID_PARAMETER',
  MISSING_PARAMETER = 'MISSING_PARAMETER',
  RATE_LIMITED = 'RATE_LIMITED',
  REQUEST_TOO_LARGE = 'REQUEST_TOO_LARGE',
  UNAUTHORIZED = 'UNAUTHORIZED',
  FORBIDDEN = 'FORBIDDEN',
  
  // Source errors (5xx - external)
  SOURCE_UNAVAILABLE = 'SOURCE_UNAVAILABLE',
  SOURCE_BLOCKED = 'SOURCE_BLOCKED',
  SOURCE_TIMEOUT = 'SOURCE_TIMEOUT',
  SCRAPE_FAILED = 'SCRAPE_FAILED',
  CIRCUIT_OPEN = 'CIRCUIT_OPEN',
  
  // Internal errors (5xx)
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  CONFIGURATION_ERROR = 'CONFIGURATION_ERROR',
  DEPENDENCY_FAILED = 'DEPENDENCY_FAILED',
  
  // Data errors
  PARSE_ERROR = 'PARSE_ERROR',
  DATA_CORRUPTION = 'DATA_CORRUPTION',
  NO_RESULTS = 'NO_RESULTS',
}

/**
 * HTTP status codes for error codes
 */
const ERROR_STATUS_CODES: Record<ErrorCode, number> = {
  [ErrorCode.VALIDATION_ERROR]: 400,
  [ErrorCode.INVALID_QUERY]: 400,
  [ErrorCode.INVALID_PARAMETER]: 400,
  [ErrorCode.MISSING_PARAMETER]: 400,
  [ErrorCode.RATE_LIMITED]: 429,
  [ErrorCode.REQUEST_TOO_LARGE]: 413,
  [ErrorCode.UNAUTHORIZED]: 401,
  [ErrorCode.FORBIDDEN]: 403,
  [ErrorCode.SOURCE_UNAVAILABLE]: 503,
  [ErrorCode.SOURCE_BLOCKED]: 502,
  [ErrorCode.SOURCE_TIMEOUT]: 504,
  [ErrorCode.SCRAPE_FAILED]: 502,
  [ErrorCode.CIRCUIT_OPEN]: 503,
  [ErrorCode.INTERNAL_ERROR]: 500,
  [ErrorCode.CONFIGURATION_ERROR]: 500,
  [ErrorCode.DEPENDENCY_FAILED]: 502,
  [ErrorCode.PARSE_ERROR]: 422,
  [ErrorCode.DATA_CORRUPTION]: 500,
  [ErrorCode.NO_RESULTS]: 200, // Not an error, but useful for tracking
};

/**
 * User-friendly messages for error codes
 */
const USER_MESSAGES: Record<ErrorCode, string> = {
  [ErrorCode.VALIDATION_ERROR]: 'Invalid request. Please check your input.',
  [ErrorCode.INVALID_QUERY]: 'Invalid search query. Please provide a valid business type and location.',
  [ErrorCode.INVALID_PARAMETER]: 'One or more parameters are invalid.',
  [ErrorCode.MISSING_PARAMETER]: 'Required parameter is missing.',
  [ErrorCode.RATE_LIMITED]: 'Too many requests. Please wait before trying again.',
  [ErrorCode.REQUEST_TOO_LARGE]: 'Request is too large. Please reduce the size.',
  [ErrorCode.UNAUTHORIZED]: 'Authentication required.',
  [ErrorCode.FORBIDDEN]: 'Access denied.',
  [ErrorCode.SOURCE_UNAVAILABLE]: 'Some data sources are temporarily unavailable.',
  [ErrorCode.SOURCE_BLOCKED]: 'Data source access was blocked.',
  [ErrorCode.SOURCE_TIMEOUT]: 'Data source took too long to respond.',
  [ErrorCode.SCRAPE_FAILED]: 'Failed to retrieve data from source.',
  [ErrorCode.CIRCUIT_OPEN]: 'Service is temporarily unavailable due to errors.',
  [ErrorCode.INTERNAL_ERROR]: 'An internal error occurred. Please try again.',
  [ErrorCode.CONFIGURATION_ERROR]: 'Service configuration error.',
  [ErrorCode.DEPENDENCY_FAILED]: 'A required service is unavailable.',
  [ErrorCode.PARSE_ERROR]: 'Failed to process the data.',
  [ErrorCode.DATA_CORRUPTION]: 'Data integrity error.',
  [ErrorCode.NO_RESULTS]: 'No results found for your query.',
};

/**
 * Base error class for CapyWeb
 */
export class CapyWebError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly userMessage: string;
  public readonly details?: Record<string, unknown>;
  public readonly timestamp: Date;
  public readonly traceId?: string;
  public readonly retryable: boolean;
  public readonly retryAfterMs?: number;

  constructor(
    code: ErrorCode,
    message: string,
    options?: {
      details?: Record<string, unknown>;
      cause?: Error;
      traceId?: string;
      retryable?: boolean;
      retryAfterMs?: number;
    }
  ) {
    super(message);
    this.name = 'CapyWebError';
    this.code = code;
    this.statusCode = ERROR_STATUS_CODES[code];
    this.userMessage = USER_MESSAGES[code];
    this.details = options?.details;
    this.timestamp = new Date();
    this.traceId = options?.traceId;
    this.retryable = options?.retryable ?? this.isRetryableCode(code);
    this.retryAfterMs = options?.retryAfterMs;

    // Preserve cause for debugging
    if (options?.cause) {
      this.cause = options.cause;
    }

    // Capture stack trace
    Error.captureStackTrace?.(this, this.constructor);
  }

  private isRetryableCode(code: ErrorCode): boolean {
    return [
      ErrorCode.SOURCE_UNAVAILABLE,
      ErrorCode.SOURCE_TIMEOUT,
      ErrorCode.RATE_LIMITED,
      ErrorCode.CIRCUIT_OPEN,
      ErrorCode.DEPENDENCY_FAILED,
    ].includes(code);
  }

  /**
   * Convert to JSON for API response
   */
  toJSON(): Record<string, unknown> {
    return {
      error: {
        code: this.code,
        message: this.userMessage,
        details: this.details,
        timestamp: this.timestamp.toISOString(),
        traceId: this.traceId,
        retryable: this.retryable,
        ...(this.retryAfterMs && { retryAfterMs: this.retryAfterMs }),
      },
    };
  }

  /**
   * Convert to detailed JSON for logging
   */
  toLogJSON(): Record<string, unknown> {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      userMessage: this.userMessage,
      statusCode: this.statusCode,
      details: this.details,
      timestamp: this.timestamp.toISOString(),
      traceId: this.traceId,
      retryable: this.retryable,
      retryAfterMs: this.retryAfterMs,
      stack: this.stack,
      cause: this.cause instanceof Error 
        ? { message: this.cause.message, stack: this.cause.stack }
        : this.cause,
    };
  }
}

/**
 * Validation Error - Invalid input
 */
export class ValidationError extends CapyWebError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(ErrorCode.VALIDATION_ERROR, message, { details });
    this.name = 'ValidationError';
  }
}

/**
 * Rate Limit Error - Too many requests
 */
export class RateLimitError extends CapyWebError {
  constructor(retryAfterMs: number, details?: Record<string, unknown>) {
    super(ErrorCode.RATE_LIMITED, 'Rate limit exceeded', {
      details,
      retryable: true,
      retryAfterMs,
    });
    this.name = 'RateLimitError';
  }
}

/**
 * Source Error - External source failure
 */
export class SourceError extends CapyWebError {
  public readonly sourceDomain: string;

  constructor(
    code: ErrorCode.SOURCE_UNAVAILABLE | ErrorCode.SOURCE_BLOCKED | ErrorCode.SOURCE_TIMEOUT | ErrorCode.SCRAPE_FAILED,
    sourceDomain: string,
    message: string,
    cause?: Error
  ) {
    super(code, message, { 
      details: { sourceDomain },
      cause,
      retryable: code !== ErrorCode.SOURCE_BLOCKED,
    });
    this.name = 'SourceError';
    this.sourceDomain = sourceDomain;
  }
}

/**
 * Circuit Open Error - Service circuit is open
 */
export class CircuitOpenError extends CapyWebError {
  public readonly serviceName: string;
  public readonly nextRetryAt: Date;

  constructor(serviceName: string, nextRetryAt: Date) {
    super(ErrorCode.CIRCUIT_OPEN, `Circuit for ${serviceName} is open`, {
      details: { serviceName, nextRetryAt: nextRetryAt.toISOString() },
      retryable: true,
      retryAfterMs: nextRetryAt.getTime() - Date.now(),
    });
    this.name = 'CircuitOpenError';
    this.serviceName = serviceName;
    this.nextRetryAt = nextRetryAt;
  }
}

/**
 * Configuration Error - Invalid configuration
 */
export class ConfigurationError extends CapyWebError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(ErrorCode.CONFIGURATION_ERROR, message, { details, retryable: false });
    this.name = 'ConfigurationError';
  }
}

/**
 * Wrap any error as a CapyWebError
 */
export function wrapError(error: unknown, traceId?: string): CapyWebError {
  if (error instanceof CapyWebError) {
    if (traceId && !error.traceId) {
      // Add traceId if missing
      return new CapyWebError(error.code, error.message, {
        details: error.details,
        cause: error.cause instanceof Error ? error.cause : undefined,
        traceId,
        retryable: error.retryable,
        retryAfterMs: error.retryAfterMs,
      });
    }
    return error;
  }

  if (error instanceof Error) {
    // Try to infer error type from message
    const message = error.message.toLowerCase();
    
    if (message.includes('timeout')) {
      return new CapyWebError(ErrorCode.SOURCE_TIMEOUT, error.message, { cause: error, traceId });
    }
    if (message.includes('rate limit') || message.includes('429')) {
      return new CapyWebError(ErrorCode.RATE_LIMITED, error.message, { cause: error, traceId });
    }
    if (message.includes('network') || message.includes('fetch failed')) {
      return new CapyWebError(ErrorCode.SOURCE_UNAVAILABLE, error.message, { cause: error, traceId });
    }
    
    return new CapyWebError(ErrorCode.INTERNAL_ERROR, error.message, { cause: error, traceId });
  }

  return new CapyWebError(ErrorCode.INTERNAL_ERROR, String(error), { traceId });
}

/**
 * Type guard for CapyWebError
 */
export function isCapyWebError(error: unknown): error is CapyWebError {
  return error instanceof CapyWebError;
}

/**
 * Check if an error is retryable
 */
export function isRetryableError(error: unknown): boolean {
  if (error instanceof CapyWebError) {
    return error.retryable;
  }
  
  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    return (
      message.includes('timeout') ||
      message.includes('network') ||
      message.includes('econnrefused') ||
      message.includes('econnreset') ||
      message.includes('fetch failed') ||
      message.includes('503') ||
      message.includes('502') ||
      message.includes('504')
    );
  }
  
  return false;
}
