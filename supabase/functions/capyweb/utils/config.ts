/**
 * Configuration Management - Environment-based config with feature flags
 * 
 * Provides:
 * - Environment-based configuration
 * - Feature flags
 * - Configurable timeouts and limits
 * - Runtime configuration validation
 */

import { ConfigurationError } from './errors.ts';
import { createLogger } from './logger.ts';

const logger = createLogger('config');

/**
 * Environment types
 */
export type Environment = 'development' | 'staging' | 'production';

/**
 * Feature flags
 */
export interface FeatureFlags {
  enableSourceDiscovery: boolean;
  enableDynamicScraping: boolean;
  enableCaching: boolean;
  enableRateLimiting: boolean;
  enableMetrics: boolean;
  enableDetailedLogging: boolean;
  enableRequestValidation: boolean;
  enableCircuitBreaker: boolean;
}

/**
 * Rate limiting configuration
 */
export interface RateLimitConfig {
  enabled: boolean;
  windowMs: number;
  maxRequests: number;
  maxRequestsPerUser: number;
  skipSuccessfulRequests: boolean;
}

/**
 * Timeout configuration
 */
export interface TimeoutConfig {
  requestTimeoutMs: number;
  scrapeTimeoutMs: number;
  discoveryTimeoutMs: number;
  totalTimeoutMs: number;
}

/**
 * Limit configuration
 */
export interface LimitConfig {
  maxRequestBodySize: number;
  maxQueryLength: number;
  maxResults: number;
  maxSources: number;
  maxConcurrency: number;
}

/**
 * Security configuration
 */
export interface SecurityConfig {
  allowedOrigins: string[];
  validateOrigin: boolean;
  sanitizeInput: boolean;
  allowedUrlSchemes: string[];
  blockedDomains: string[];
}

/**
 * Logging configuration
 */
export interface LoggingConfig {
  level: 'debug' | 'info' | 'warn' | 'error';
  includeTimestamp: boolean;
  includeTraceId: boolean;
  includeComponent: boolean;
  logRequests: boolean;
  logResponses: boolean;
  logPerformance: boolean;
  redactSensitiveData: boolean;
  sensitiveFields: string[];
}

/**
 * Full configuration
 */
export interface Config {
  environment: Environment;
  serviceName: string;
  version: string;
  features: FeatureFlags;
  rateLimit: RateLimitConfig;
  timeouts: TimeoutConfig;
  limits: LimitConfig;
  security: SecurityConfig;
  logging: LoggingConfig;
}

/**
 * Default configuration values
 */
const defaultConfig: Config = {
  environment: 'development',
  serviceName: 'capyweb',
  version: '1.0.0',
  
  features: {
    enableSourceDiscovery: true,
    enableDynamicScraping: true,
    enableCaching: true,
    enableRateLimiting: true,
    enableMetrics: true,
    enableDetailedLogging: false,
    enableRequestValidation: true,
    enableCircuitBreaker: true,
  },
  
  rateLimit: {
    enabled: true,
    windowMs: 60000, // 1 minute
    maxRequests: 100,
    maxRequestsPerUser: 20,
    skipSuccessfulRequests: false,
  },
  
  timeouts: {
    requestTimeoutMs: 30000,
    scrapeTimeoutMs: 15000,
    discoveryTimeoutMs: 10000,
    totalTimeoutMs: 60000,
  },
  
  limits: {
    maxRequestBodySize: 1024 * 10, // 10KB
    maxQueryLength: 500,
    maxResults: 100,
    maxSources: 10,
    maxConcurrency: 5,
  },
  
  security: {
    allowedOrigins: ['*'], // Configure for production
    validateOrigin: false,
    sanitizeInput: true,
    allowedUrlSchemes: ['http', 'https'],
    blockedDomains: [],
  },
  
  logging: {
    level: 'info',
    includeTimestamp: true,
    includeTraceId: true,
    includeComponent: true,
    logRequests: true,
    logResponses: true,
    logPerformance: true,
    redactSensitiveData: true,
    sensitiveFields: ['password', 'token', 'apiKey', 'secret', 'authorization'],
  },
};

/**
 * Production configuration overrides
 */
const productionOverrides: Partial<Config> = {
  features: {
    ...defaultConfig.features,
    enableDetailedLogging: false,
  },
  rateLimit: {
    ...defaultConfig.rateLimit,
    enabled: true,
    maxRequests: 50,
    maxRequestsPerUser: 10,
  },
  security: {
    ...defaultConfig.security,
    validateOrigin: true,
    allowedOrigins: [], // Must be explicitly configured
  },
  logging: {
    ...defaultConfig.logging,
    level: 'info',
    logRequests: true,
    logResponses: false, // Reduce verbosity in prod
    redactSensitiveData: true,
  },
};

/**
 * Development configuration overrides
 */
const developmentOverrides: Partial<Config> = {
  features: {
    ...defaultConfig.features,
    enableDetailedLogging: true,
    enableRateLimiting: false,
  },
  logging: {
    ...defaultConfig.logging,
    level: 'debug',
    logRequests: true,
    logResponses: true,
    redactSensitiveData: false,
  },
};

/**
 * Get environment from env var
 */
function getEnvironment(): Environment {
  const env = Deno.env.get('DENO_ENV') || Deno.env.get('ENVIRONMENT') || 'development';
  if (['development', 'staging', 'production'].includes(env)) {
    return env as Environment;
  }
  return 'development';
}

/**
 * Parse boolean from env var
 */
function parseEnvBool(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) return defaultValue;
  return value.toLowerCase() === 'true' || value === '1';
}

/**
 * Parse number from env var
 */
function parseEnvNumber(value: string | undefined, defaultValue: number): number {
  if (value === undefined) return defaultValue;
  const num = parseInt(value, 10);
  return isNaN(num) ? defaultValue : num;
}

/**
 * Parse array from env var (comma-separated)
 */
function parseEnvArray(value: string | undefined, defaultValue: string[]): string[] {
  if (value === undefined) return defaultValue;
  return value.split(',').map(s => s.trim()).filter(Boolean);
}

/**
 * Build configuration from environment
 */
function buildConfig(): Config {
  const environment = getEnvironment();
  
  // Start with defaults
  let config = { ...defaultConfig };
  
  // Apply environment-specific overrides
  if (environment === 'production') {
    config = { ...config, ...productionOverrides };
    config.features = { ...config.features, ...productionOverrides.features };
    config.rateLimit = { ...config.rateLimit, ...productionOverrides.rateLimit };
    config.security = { ...config.security, ...productionOverrides.security };
    config.logging = { ...config.logging, ...productionOverrides.logging };
  } else if (environment === 'development') {
    config = { ...config, ...developmentOverrides };
    config.features = { ...config.features, ...developmentOverrides.features };
    config.logging = { ...config.logging, ...developmentOverrides.logging };
  }
  
  config.environment = environment;
  
  // Override from environment variables
  config.serviceName = Deno.env.get('SERVICE_NAME') || config.serviceName;
  config.version = Deno.env.get('SERVICE_VERSION') || config.version;
  
  // Feature flags from env
  config.features.enableSourceDiscovery = parseEnvBool(Deno.env.get('FEATURE_SOURCE_DISCOVERY'), config.features.enableSourceDiscovery);
  config.features.enableDynamicScraping = parseEnvBool(Deno.env.get('FEATURE_DYNAMIC_SCRAPING'), config.features.enableDynamicScraping);
  config.features.enableCaching = parseEnvBool(Deno.env.get('FEATURE_CACHING'), config.features.enableCaching);
  config.features.enableRateLimiting = parseEnvBool(Deno.env.get('FEATURE_RATE_LIMITING'), config.features.enableRateLimiting);
  config.features.enableMetrics = parseEnvBool(Deno.env.get('FEATURE_METRICS'), config.features.enableMetrics);
  config.features.enableDetailedLogging = parseEnvBool(Deno.env.get('FEATURE_DETAILED_LOGGING'), config.features.enableDetailedLogging);
  config.features.enableRequestValidation = parseEnvBool(Deno.env.get('FEATURE_REQUEST_VALIDATION'), config.features.enableRequestValidation);
  config.features.enableCircuitBreaker = parseEnvBool(Deno.env.get('FEATURE_CIRCUIT_BREAKER'), config.features.enableCircuitBreaker);
  
  // Rate limit from env
  config.rateLimit.enabled = parseEnvBool(Deno.env.get('RATE_LIMIT_ENABLED'), config.rateLimit.enabled);
  config.rateLimit.windowMs = parseEnvNumber(Deno.env.get('RATE_LIMIT_WINDOW_MS'), config.rateLimit.windowMs);
  config.rateLimit.maxRequests = parseEnvNumber(Deno.env.get('RATE_LIMIT_MAX_REQUESTS'), config.rateLimit.maxRequests);
  config.rateLimit.maxRequestsPerUser = parseEnvNumber(Deno.env.get('RATE_LIMIT_MAX_PER_USER'), config.rateLimit.maxRequestsPerUser);
  
  // Timeouts from env
  config.timeouts.requestTimeoutMs = parseEnvNumber(Deno.env.get('REQUEST_TIMEOUT_MS'), config.timeouts.requestTimeoutMs);
  config.timeouts.scrapeTimeoutMs = parseEnvNumber(Deno.env.get('SCRAPE_TIMEOUT_MS'), config.timeouts.scrapeTimeoutMs);
  config.timeouts.discoveryTimeoutMs = parseEnvNumber(Deno.env.get('DISCOVERY_TIMEOUT_MS'), config.timeouts.discoveryTimeoutMs);
  config.timeouts.totalTimeoutMs = parseEnvNumber(Deno.env.get('TOTAL_TIMEOUT_MS'), config.timeouts.totalTimeoutMs);
  
  // Limits from env
  config.limits.maxRequestBodySize = parseEnvNumber(Deno.env.get('MAX_REQUEST_BODY_SIZE'), config.limits.maxRequestBodySize);
  config.limits.maxQueryLength = parseEnvNumber(Deno.env.get('MAX_QUERY_LENGTH'), config.limits.maxQueryLength);
  config.limits.maxResults = parseEnvNumber(Deno.env.get('MAX_RESULTS'), config.limits.maxResults);
  config.limits.maxSources = parseEnvNumber(Deno.env.get('MAX_SOURCES'), config.limits.maxSources);
  config.limits.maxConcurrency = parseEnvNumber(Deno.env.get('MAX_CONCURRENCY'), config.limits.maxConcurrency);
  
  // Security from env
  config.security.allowedOrigins = parseEnvArray(Deno.env.get('ALLOWED_ORIGINS'), config.security.allowedOrigins);
  config.security.validateOrigin = parseEnvBool(Deno.env.get('VALIDATE_ORIGIN'), config.security.validateOrigin);
  config.security.sanitizeInput = parseEnvBool(Deno.env.get('SANITIZE_INPUT'), config.security.sanitizeInput);
  config.security.blockedDomains = parseEnvArray(Deno.env.get('BLOCKED_DOMAINS'), config.security.blockedDomains);
  
  // Logging from env
  const logLevel = Deno.env.get('LOG_LEVEL');
  if (logLevel && ['debug', 'info', 'warn', 'error'].includes(logLevel)) {
    config.logging.level = logLevel as 'debug' | 'info' | 'warn' | 'error';
  }
  config.logging.logRequests = parseEnvBool(Deno.env.get('LOG_REQUESTS'), config.logging.logRequests);
  config.logging.logResponses = parseEnvBool(Deno.env.get('LOG_RESPONSES'), config.logging.logResponses);
  config.logging.logPerformance = parseEnvBool(Deno.env.get('LOG_PERFORMANCE'), config.logging.logPerformance);
  
  return config;
}

/**
 * Validate configuration
 */
function validateConfig(config: Config): void {
  const errors: string[] = [];
  
  // Validate timeouts
  if (config.timeouts.requestTimeoutMs <= 0) {
    errors.push('requestTimeoutMs must be positive');
  }
  if (config.timeouts.totalTimeoutMs < config.timeouts.requestTimeoutMs) {
    errors.push('totalTimeoutMs must be >= requestTimeoutMs');
  }
  
  // Validate limits
  if (config.limits.maxResults <= 0 || config.limits.maxResults > 1000) {
    errors.push('maxResults must be between 1 and 1000');
  }
  if (config.limits.maxSources <= 0 || config.limits.maxSources > 50) {
    errors.push('maxSources must be between 1 and 50');
  }
  
  // Validate rate limiting
  if (config.rateLimit.enabled && config.rateLimit.maxRequests <= 0) {
    errors.push('maxRequests must be positive when rate limiting is enabled');
  }
  
  // Production-specific validations
  if (config.environment === 'production') {
    if (config.security.allowedOrigins.includes('*')) {
      logger.warn('Production with wildcard CORS is not recommended');
    }
    if (!config.features.enableRateLimiting) {
      logger.warn('Rate limiting is disabled in production');
    }
  }
  
  if (errors.length > 0) {
    throw new ConfigurationError('Invalid configuration', { errors });
  }
}

// Build and validate configuration on load
let _config: Config;

try {
  _config = buildConfig();
  validateConfig(_config);
  
  logger.info('Configuration loaded', {
    environment: _config.environment,
    version: _config.version,
    features: Object.entries(_config.features)
      .filter(([_, v]) => v)
      .map(([k]) => k),
  });
} catch (error) {
  logger.error('Configuration error', error instanceof Error ? error : { error: String(error) });
  throw error;
}

/**
 * Get the current configuration (immutable)
 */
export function getConfig(): Readonly<Config> {
  return Object.freeze({ ..._config });
}

/**
 * Check if a feature is enabled
 */
export function isFeatureEnabled(feature: keyof FeatureFlags): boolean {
  return _config.features[feature];
}

/**
 * Get specific config section
 */
export function getTimeouts(): Readonly<TimeoutConfig> {
  return Object.freeze({ ..._config.timeouts });
}

export function getLimits(): Readonly<LimitConfig> {
  return Object.freeze({ ..._config.limits });
}

export function getSecurity(): Readonly<SecurityConfig> {
  return Object.freeze({ ..._config.security });
}

export function getRateLimit(): Readonly<RateLimitConfig> {
  return Object.freeze({ ..._config.rateLimit });
}

export function getLogging(): Readonly<LoggingConfig> {
  return Object.freeze({ ..._config.logging });
}

/**
 * Reload configuration (useful for testing or dynamic reloads)
 */
export function reloadConfig(): void {
  _config = buildConfig();
  validateConfig(_config);
  logger.info('Configuration reloaded');
}

// Export config instance for direct access
export const config = _config;
