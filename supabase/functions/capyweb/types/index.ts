/**
 * CapyWeb Types - Shared type definitions for the intelligent lead discovery system
 */

// ============= Business Lead Types =============

export interface BusinessLead {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  website?: string;
  rating?: number;
  reviewCount?: number;
  categories?: string[];
  source: string;
  sourceUrl: string;
  confidence: number; // 0-1 score of data quality
  extractedAt: Date;
  rawData?: Record<string, unknown>;
}

export interface DeduplicatedLead extends BusinessLead {
  sources: string[];
  mergedFrom: string[]; // IDs of original leads
}

// ============= Query Types =============

export interface ParsedQuery {
  industry: string;
  businessType: string;
  location: {
    city?: string;
    state?: string;
    region?: string;
    country: string;
  };
  modifiers: string[]; // e.g., "best", "top", "licensed"
  intent: 'local_service' | 'b2b' | 'professional' | 'restaurant' | 'retail' | 'general';
  rawQuery: string;
}

// ============= Source Types =============

export type SourceCategory = 
  | 'review_site'        // Yelp, Google, TripAdvisor
  | 'business_directory' // BBB, Chamber of Commerce
  | 'trade_association'  // Industry-specific orgs
  | 'local_directory'    // City/regional directories
  | 'government_registry'// State business registrations
  | 'industry_directory' // Niche directories (e.g., HomeAdvisor for contractors)
  | 'social_media'       // LinkedIn, Facebook business pages
  | 'aggregator';        // Sites that aggregate from multiple sources

export interface DiscoveredSource {
  url: string;
  domain: string;
  category: SourceCategory;
  name: string;
  relevanceScore: number;   // 0-1, how relevant to query
  trustScore: number;       // 0-1, domain authority/trust
  richness: DataRichness;
  scrapability: Scrapability;
  discoveredAt: Date;
  searchQuery: string;      // Query that found this source
}

export interface DataRichness {
  hasEmail: boolean;
  hasPhone: boolean;
  hasAddress: boolean;
  hasWebsite: boolean;
  hasRating: boolean;
  hasReviews: boolean;
  richScore: number; // 0-1 overall richness
}

export interface Scrapability {
  requiresJS: boolean;
  hasAntiBot: boolean;
  hasPagination: boolean;
  estimatedDifficulty: 'easy' | 'medium' | 'hard' | 'blocked';
  notes?: string;
}

export interface RankedSource extends DiscoveredSource {
  finalScore: number;
  rank: number;
  shouldScrape: boolean;
  skipReason?: string;
}

// ============= Scraping Types =============

export interface ScrapeRequest {
  source: RankedSource;
  query: ParsedQuery;
  maxResults: number;
  timeout: number;
}

export interface ScrapeResult {
  source: string;
  url: string;
  success: boolean;
  leads: BusinessLead[];
  error?: string;
  metrics: ScrapeMetrics;
}

export interface ScrapeMetrics {
  startTime: Date;
  endTime: Date;
  durationMs: number;
  requestCount: number;
  bytesDownloaded: number;
  leadsFound: number;
  pagesScraped: number;
}

// ============= Cache Types =============

export interface CacheEntry<T> {
  key: string;
  value: T;
  createdAt: Date;
  expiresAt: Date;
  hits: number;
}

export interface SourceCacheKey {
  industry: string;
  location: string;
}

// ============= Circuit Breaker Types =============

export type CircuitState = 'closed' | 'open' | 'half-open';

export interface CircuitBreakerConfig {
  failureThreshold: number;    // Failures before opening
  successThreshold: number;    // Successes to close from half-open
  timeout: number;             // Time in open state before half-open (ms)
  monitorInterval: number;     // Interval to check state (ms)
}

export interface CircuitBreakerState {
  state: CircuitState;
  failures: number;
  successes: number;
  lastFailure?: Date;
  lastSuccess?: Date;
  nextRetry?: Date;
}

// ============= Metrics Types =============

export interface CapyWebMetrics {
  queriesProcessed: number;
  sourcesDiscovered: number;
  sourcesScrapped: number;
  leadsFound: number;
  leadsAfterDedup: number;
  avgLatencyMs: number;
  errorRate: number;
  cacheHitRate: number;
  sourceSuccessRates: Record<string, number>;
}

export interface SourceMetrics {
  domain: string;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  totalLeads: number;
  avgLatencyMs: number;
  lastRequestAt?: Date;
  consecutiveFailures: number;
}

// ============= Logging Types =============

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  timestamp: Date;
  level: LogLevel;
  component: string;
  message: string;
  data?: Record<string, unknown>;
  traceId?: string;
  spanId?: string;
}

// ============= API Types =============

export interface CapyWebRequest {
  query: string;
  maxResults?: number;
  timeout?: number;
  // Pagination parameters
  limit?: number;
  offset?: number;
  filters?: {
    minRating?: number;
    hasEmail?: boolean;
    hasPhone?: boolean;
    categories?: string[];
  };
  options?: {
    skipCache?: boolean;
    includeRawData?: boolean;
    maxSources?: number;
  };
}

export interface CapyWebResponse {
  success: boolean;
  data: {
    query: ParsedQuery;
    leads: DeduplicatedLead[];
    pagination: {
      total: number;
      limit: number;
      offset: number;
      hasMore: boolean;
    };
    metrics: {
      totalFound: number;
      afterDedup: number;
      sourcesUsed: string[];
      processingTimeMs: number;
    };
  };
  error?: string;
  code?: string;
}
