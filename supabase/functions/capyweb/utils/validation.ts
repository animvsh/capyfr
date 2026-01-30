/**
 * Request Validation & Sanitization
 * 
 * Provides:
 * - Input validation
 * - Input sanitization
 * - URL validation
 * - Request size limits
 */

import { ValidationError, ErrorCode, CapyWebError } from './errors.ts';
import { getConfig, getLimits, getSecurity } from './config.ts';
import { createLogger } from './logger.ts';
import type { CapyWebRequest } from '../types/index.ts';

const logger = createLogger('validation');

/**
 * Validation result
 */
export interface ValidationResult {
  valid: boolean;
  errors: string[];
  sanitizedValue?: unknown;
}

/**
 * Sanitize a string by removing potentially dangerous characters
 */
export function sanitizeString(input: string, options?: {
  maxLength?: number;
  allowHtml?: boolean;
  allowNewlines?: boolean;
}): string {
  let result = input;
  
  // Trim whitespace
  result = result.trim();
  
  // Remove null bytes
  result = result.replace(/\x00/g, '');
  
  // Remove control characters (except newlines if allowed)
  if (options?.allowNewlines) {
    result = result.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  } else {
    result = result.replace(/[\x00-\x1F\x7F]/g, '');
  }
  
  // Encode HTML entities if not allowed
  if (!options?.allowHtml) {
    result = result
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
  
  // Truncate if too long
  if (options?.maxLength && result.length > options.maxLength) {
    result = result.slice(0, options.maxLength);
  }
  
  return result;
}

/**
 * Sanitize a query string (less strict than general string)
 */
export function sanitizeQuery(query: string): string {
  const limits = getLimits();
  
  let result = query.trim();
  
  // Remove null bytes and control characters
  result = result.replace(/[\x00-\x1F\x7F]/g, ' ');
  
  // Collapse multiple spaces
  result = result.replace(/\s+/g, ' ');
  
  // Remove script tags and common XSS patterns
  result = result.replace(/<script[^>]*>.*?<\/script>/gi, '');
  result = result.replace(/javascript:/gi, '');
  result = result.replace(/on\w+\s*=/gi, '');
  
  // Truncate
  if (result.length > limits.maxQueryLength) {
    result = result.slice(0, limits.maxQueryLength);
  }
  
  return result;
}

/**
 * Validate a URL
 */
export function validateUrl(url: string, options?: {
  allowedSchemes?: string[];
  blockedDomains?: string[];
  requireHttps?: boolean;
}): ValidationResult {
  const security = getSecurity();
  const errors: string[] = [];
  
  try {
    const parsed = new URL(url);
    
    // Check scheme
    const allowedSchemes = options?.allowedSchemes || security.allowedUrlSchemes;
    if (!allowedSchemes.includes(parsed.protocol.replace(':', ''))) {
      errors.push(`URL scheme '${parsed.protocol}' is not allowed. Allowed: ${allowedSchemes.join(', ')}`);
    }
    
    // Check HTTPS requirement
    if (options?.requireHttps && parsed.protocol !== 'https:') {
      errors.push('HTTPS is required');
    }
    
    // Check blocked domains
    const blockedDomains = options?.blockedDomains || security.blockedDomains;
    const hostname = parsed.hostname.toLowerCase();
    for (const blocked of blockedDomains) {
      if (hostname === blocked || hostname.endsWith('.' + blocked)) {
        errors.push(`Domain '${hostname}' is blocked`);
        break;
      }
    }
    
    // Check for localhost/private IPs in production
    const config = getConfig();
    if (config.environment === 'production') {
      if (
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname.startsWith('192.168.') ||
        hostname.startsWith('10.') ||
        hostname.startsWith('172.16.')
      ) {
        errors.push('Private/local URLs are not allowed in production');
      }
    }
    
  } catch (_error) {
    errors.push('Invalid URL format');
  }
  
  return {
    valid: errors.length === 0,
    errors,
    sanitizedValue: url,
  };
}

/**
 * Validate request origin
 */
export function validateOrigin(origin: string | null): ValidationResult {
  const security = getSecurity();
  const errors: string[] = [];
  
  if (!security.validateOrigin) {
    return { valid: true, errors: [] };
  }
  
  if (!origin) {
    errors.push('Origin header is required');
    return { valid: false, errors };
  }
  
  // Check against allowed origins
  if (security.allowedOrigins.length > 0) {
    const isAllowed = security.allowedOrigins.some(allowed => {
      if (allowed === '*') return true;
      if (allowed.startsWith('*.')) {
        // Wildcard subdomain matching
        const domain = allowed.slice(2);
        try {
          const parsed = new URL(origin);
          return parsed.hostname === domain || parsed.hostname.endsWith('.' + domain);
        } catch {
          return false;
        }
      }
      return allowed === origin;
    });
    
    if (!isAllowed) {
      errors.push(`Origin '${origin}' is not allowed`);
    }
  }
  
  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Validate CapyWeb request
 */
export function validateRequest(body: unknown): { 
  valid: boolean; 
  errors: string[]; 
  request?: CapyWebRequest;
} {
  const errors: string[] = [];
  const limits = getLimits();
  
  // Check if body is an object
  if (!body || typeof body !== 'object') {
    errors.push('Request body must be a JSON object');
    return { valid: false, errors };
  }
  
  const req = body as Record<string, unknown>;
  
  // Validate query (required)
  if (!req.query) {
    errors.push('Missing required field: query');
  } else if (typeof req.query !== 'string') {
    errors.push('Field "query" must be a string');
  } else if (req.query.length === 0) {
    errors.push('Field "query" cannot be empty');
  } else if (req.query.length > limits.maxQueryLength) {
    errors.push(`Field "query" exceeds maximum length of ${limits.maxQueryLength}`);
  }
  
  // Validate maxResults (optional)
  if (req.maxResults !== undefined) {
    if (typeof req.maxResults !== 'number') {
      errors.push('Field "maxResults" must be a number');
    } else if (req.maxResults < 1 || req.maxResults > limits.maxResults) {
      errors.push(`Field "maxResults" must be between 1 and ${limits.maxResults}`);
    }
  }
  
  // Validate timeout (optional)
  if (req.timeout !== undefined) {
    if (typeof req.timeout !== 'number') {
      errors.push('Field "timeout" must be a number');
    } else if (req.timeout < 1000 || req.timeout > 120000) {
      errors.push('Field "timeout" must be between 1000 and 120000 milliseconds');
    }
  }
  
  // Validate filters (optional)
  if (req.filters !== undefined) {
    if (typeof req.filters !== 'object') {
      errors.push('Field "filters" must be an object');
    } else {
      const filters = req.filters as Record<string, unknown>;
      
      if (filters.minRating !== undefined) {
        if (typeof filters.minRating !== 'number' || filters.minRating < 0 || filters.minRating > 5) {
          errors.push('Field "filters.minRating" must be a number between 0 and 5');
        }
      }
      
      if (filters.hasEmail !== undefined && typeof filters.hasEmail !== 'boolean') {
        errors.push('Field "filters.hasEmail" must be a boolean');
      }
      
      if (filters.hasPhone !== undefined && typeof filters.hasPhone !== 'boolean') {
        errors.push('Field "filters.hasPhone" must be a boolean');
      }
      
      if (filters.categories !== undefined) {
        if (!Array.isArray(filters.categories)) {
          errors.push('Field "filters.categories" must be an array');
        } else if (filters.categories.some(c => typeof c !== 'string')) {
          errors.push('Field "filters.categories" must contain only strings');
        }
      }
    }
  }
  
  // Validate options (optional)
  if (req.options !== undefined) {
    if (typeof req.options !== 'object') {
      errors.push('Field "options" must be an object');
    } else {
      const options = req.options as Record<string, unknown>;
      
      if (options.skipCache !== undefined && typeof options.skipCache !== 'boolean') {
        errors.push('Field "options.skipCache" must be a boolean');
      }
      
      if (options.includeRawData !== undefined && typeof options.includeRawData !== 'boolean') {
        errors.push('Field "options.includeRawData" must be a boolean');
      }
      
      if (options.maxSources !== undefined) {
        if (typeof options.maxSources !== 'number' || options.maxSources < 1 || options.maxSources > limits.maxSources) {
          errors.push(`Field "options.maxSources" must be a number between 1 and ${limits.maxSources}`);
        }
      }
    }
  }
  
  if (errors.length > 0) {
    return { valid: false, errors };
  }
  
  // Sanitize and return validated request
  const validatedRequest: CapyWebRequest = {
    query: sanitizeQuery(req.query as string),
    maxResults: req.maxResults as number | undefined,
    timeout: req.timeout as number | undefined,
    filters: req.filters as CapyWebRequest['filters'],
    options: req.options as CapyWebRequest['options'],
  };
  
  return { valid: true, errors: [], request: validatedRequest };
}

/**
 * Validate request body size
 */
export function validateRequestSize(contentLength: number | null): void {
  const limits = getLimits();
  
  if (contentLength !== null && contentLength > limits.maxRequestBodySize) {
    throw new CapyWebError(
      ErrorCode.REQUEST_TOO_LARGE,
      `Request body too large: ${contentLength} bytes (max: ${limits.maxRequestBodySize})`,
      { details: { contentLength, maxSize: limits.maxRequestBodySize } }
    );
  }
}

/**
 * Create a validation error from validation result
 */
export function createValidationError(result: ValidationResult): ValidationError {
  return new ValidationError(
    `Validation failed: ${result.errors.join('; ')}`,
    { errors: result.errors }
  );
}

/**
 * Middleware to validate and sanitize request
 */
export function validateAndSanitize(
  body: unknown,
  origin: string | null,
  contentLength: number | null
): CapyWebRequest {
  const config = getConfig();
  
  // Validate request size
  validateRequestSize(contentLength);
  
  // Validate origin
  if (config.security.validateOrigin) {
    const originResult = validateOrigin(origin);
    if (!originResult.valid) {
      throw new CapyWebError(ErrorCode.FORBIDDEN, originResult.errors.join('; '));
    }
  }
  
  // Validate request body
  const requestResult = validateRequest(body);
  if (!requestResult.valid) {
    throw new ValidationError(requestResult.errors.join('; '), { errors: requestResult.errors });
  }
  
  logger.debug('Request validated', { query: requestResult.request?.query });
  
  return requestResult.request!;
}
