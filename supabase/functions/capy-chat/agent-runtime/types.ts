/**
 * ALIVE + AWARE Agent Runtime Types
 * 
 * Core type definitions for the autonomous agent system.
 */

// ============= Core State Types =============

export type AgentState = 
  | 'CREATED'
  | 'PLANNING'
  | 'RUNNING'
  | 'PAUSED'
  | 'COMPLETED'
  | 'ERROR'
  | 'STOPPED'
  | 'TERMINATED';

export type TargetType = 'person' | 'business' | 'both';

export type DataNeed = 'email' | 'phone' | 'linkedin' | 'title' | 'company' | 'address';

export type CompanySize = 'startup' | 'smb' | 'enterprise' | 'any';

export type ConfidencePhase = 'exploring' | 'gathering' | 'refining' | 'complete';

// ============= Cancellation =============

export interface CancellationToken {
  readonly signal: AbortSignal;
  readonly isAborted: boolean;
  readonly reason?: string;
  abort: (reason?: string) => void;
  throwIfAborted: () => void;
}

export class AbortedError extends Error {
  constructor(reason?: string) {
    super(reason || 'Operation aborted');
    this.name = 'AbortedError';
  }
}

export function createCancellationToken(): CancellationToken {
  const controller = new AbortController();
  let abortReason: string | undefined;
  let alreadyAborted = false;
  
  return {
    get signal() { return controller.signal; },
    get isAborted() { return controller.signal.aborted; },
    get reason() { return abortReason; },
    abort(reason?: string) {
      // Keep first abort reason (idempotent)
      if (alreadyAborted) return;
      alreadyAborted = true;
      abortReason = reason;
      controller.abort(reason);
    },
    throwIfAborted() {
      if (controller.signal.aborted) {
        throw new AbortedError(abortReason);
      }
    },
  };
}

// ============= Source Types =============

export type SourceName = 
  | 'apollo'
  | 'clado'
  | 'rocketreach'
  | 'pdl'
  | 'linkedin'
  | 'crunchbase'
  | 'business_registry'
  | 'google_maps'
  | 'yelp'
  | 'yellow_pages'
  | 'website'
  | 'web_search'
  | 'conference';

export type SourceTier = 1 | 2 | 3 | 4;

export interface SourceConfig {
  name: SourceName;
  tier: SourceTier;
  priority: number;
  enabled: boolean;
  rateLimit: number;       // requests per minute
  costPerHit: number;      // in cents
  expectedEmailRate: number;
  expectedPhoneRate: number;
  bestFor: TargetType[];
}

export const SOURCE_CONFIGS: Record<SourceName, SourceConfig> = {
  apollo: {
    name: 'apollo',
    tier: 1,
    priority: 1,
    enabled: true,
    rateLimit: 60,
    costPerHit: 10,
    expectedEmailRate: 0.85,
    expectedPhoneRate: 0.60,
    bestFor: ['person'],
  },
  clado: {
    name: 'clado',
    tier: 1,
    priority: 2,
    enabled: true,
    rateLimit: 30,
    costPerHit: 8,
    expectedEmailRate: 0.80,
    expectedPhoneRate: 0.55,
    bestFor: ['person'],
  },
  rocketreach: {
    name: 'rocketreach',
    tier: 1,
    priority: 3,
    enabled: true,
    rateLimit: 40,
    costPerHit: 12,
    expectedEmailRate: 0.75,
    expectedPhoneRate: 0.45,
    bestFor: ['person'],
  },
  pdl: {
    name: 'pdl',
    tier: 1,
    priority: 4,
    enabled: true,
    rateLimit: 100,
    costPerHit: 5,
    expectedEmailRate: 0.70,
    expectedPhoneRate: 0.40,
    bestFor: ['person', 'business'],
  },
  linkedin: {
    name: 'linkedin',
    tier: 2,
    priority: 5,
    enabled: true,
    rateLimit: 20,
    costPerHit: 0,
    expectedEmailRate: 0.20,
    expectedPhoneRate: 0.05,
    bestFor: ['person'],
  },
  crunchbase: {
    name: 'crunchbase',
    tier: 2,
    priority: 6,
    enabled: true,
    rateLimit: 30,
    costPerHit: 2,
    expectedEmailRate: 0.30,
    expectedPhoneRate: 0.10,
    bestFor: ['business', 'person'],
  },
  business_registry: {
    name: 'business_registry',
    tier: 2,
    priority: 7,
    enabled: true,
    rateLimit: 50,
    costPerHit: 0,
    expectedEmailRate: 0.10,
    expectedPhoneRate: 0.05,
    bestFor: ['business'],
  },
  google_maps: {
    name: 'google_maps',
    tier: 3,
    priority: 8,
    enabled: true,
    rateLimit: 100,
    costPerHit: 0,
    expectedEmailRate: 0.05,
    expectedPhoneRate: 0.90,
    bestFor: ['business'],
  },
  yelp: {
    name: 'yelp',
    tier: 3,
    priority: 9,
    enabled: true,
    rateLimit: 50,
    costPerHit: 0,
    expectedEmailRate: 0.05,
    expectedPhoneRate: 0.80,
    bestFor: ['business'],
  },
  yellow_pages: {
    name: 'yellow_pages',
    tier: 3,
    priority: 10,
    enabled: true,
    rateLimit: 50,
    costPerHit: 0,
    expectedEmailRate: 0.05,
    expectedPhoneRate: 0.85,
    bestFor: ['business'],
  },
  website: {
    name: 'website',
    tier: 4,
    priority: 11,
    enabled: true,
    rateLimit: 20,
    costPerHit: 0,
    expectedEmailRate: 0.40,
    expectedPhoneRate: 0.30,
    bestFor: ['business', 'person'],
  },
  web_search: {
    name: 'web_search',
    tier: 4,
    priority: 12,
    enabled: true,
    rateLimit: 30,
    costPerHit: 0,
    expectedEmailRate: 0.20,
    expectedPhoneRate: 0.15,
    bestFor: ['business', 'person'],
  },
  conference: {
    name: 'conference',
    tier: 4,
    priority: 13,
    enabled: true,
    rateLimit: 20,
    costPerHit: 0,
    expectedEmailRate: 0.15,
    expectedPhoneRate: 0.05,
    bestFor: ['person'],
  },
};

// ============= Search Planning =============

export interface Location {
  city?: string;
  state?: string;
  country?: string;
  region?: string;
}

export interface SearchRequirements {
  targetType: TargetType;
  roles?: string[];
  industries?: string[];
  locations?: Location[];
  companySize?: CompanySize;
  dataNeeds: DataNeed[];
  keywords?: string[];
}

export interface SearchBudget {
  maxSources: number;
  maxTimeMs: number;
  maxCost: number;      // in cents
  targetLeads: number;
}

export interface SearchPhase {
  id: string;
  tier: SourceTier;
  sources: SourceConfig[];
  parallelism: number;
  expectedLeads: number;
  expectedConfidence: number;
  dependsOn?: string[];
}

export interface SearchPlan {
  id: string;
  query: string;
  intent: QueryIntent;
  requirements: SearchRequirements;
  phases: SearchPhase[];
  budget: SearchBudget;
  confidenceTarget: number;
  estimatedTimeMs: number;
  createdAt: Date;
}

// ============= Query Intent =============

export type QueryIntent = 
  | 'discover_businesses'
  | 'discover_people'
  | 'find_owners'
  | 'find_by_role'
  | 'enrich_leads'
  | 'general_search';

export interface ParsedQuery {
  intent: QueryIntent;
  businessType?: string;
  role?: string;
  location?: Location;
  industry?: string;
  modifiers: string[];
  targetAudience?: string;
  rawQuery: string;
}

// ============= Lead Types =============

export interface Lead {
  id: string;
  name: string;
  type: 'person' | 'business';
  
  // Contact info
  email?: string;
  emailVerified?: boolean;
  phone?: string;
  linkedinUrl?: string;
  
  // Person-specific
  title?: string;
  company?: string;
  
  // Business-specific
  website?: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  categories?: string[];
  rating?: number;
  reviewCount?: number;
  
  // Metadata
  source: SourceName;
  sourceUrl?: string;
  confidence: number;
  extractedAt: Date;
  rawData?: Record<string, unknown>;
}

// ============= Task Types =============

export type TaskStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface Task {
  id: string;
  phaseId: string;
  source: SourceName;
  query: string;
  params?: Record<string, unknown>;
  status: TaskStatus;
  priority: number;
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  result?: TaskResult;
  error?: string;
  retryCount: number;
}

export interface TaskResult {
  leads: Lead[];
  duration: number;
  source: SourceName;
}

export interface PhaseResult {
  phaseId: string;
  tier: SourceTier;
  results: TaskResult[];
  totalLeads: number;
  duration: number;
  confidence: number;
}

// ============= Confidence Tracking =============

export interface ConfidenceMetrics {
  emailCoverage: number;
  phoneCoverage: number;
  titleMatch: number;
  companyMatch: number;
  sourceAgreement: number;
  freshness: number;
  overall: number;
}

export interface ConfidenceHistory {
  timestamp: number;
  metrics: ConfidenceMetrics;
  leadCount: number;
  phase: ConfidencePhase;
}

export interface StopCondition {
  name: string;
  check: (metrics: ConfidenceMetrics, leads: Lead[], history: ConfidenceHistory[]) => boolean;
}

// ============= Agent State =============

export interface AgentContext {
  id: string;
  userId: string;
  sessionId: string;
  query: string;
  state: AgentState;
  
  // Planning
  plan?: SearchPlan;
  
  // Execution
  currentPhase?: string;
  tasks: Task[];
  completedTasks: Task[];
  
  // Results
  leads: Lead[];
  confidence: ConfidenceMetrics;
  confidenceHistory: ConfidenceHistory[];
  
  // Timing
  createdAt: Date;
  startedAt?: Date;
  pausedAt?: Date;
  completedAt?: Date;
  
  // Error handling
  errors: AgentError[];
  retryCount: number;
}

export interface AgentError {
  code: string;
  message: string;
  source?: SourceName;
  timestamp: Date;
  recoverable: boolean;
}

// ============= SSE Events =============

export type SSEEventType = 
  | 'agent:created'
  | 'agent:planning'
  | 'agent:plan'
  | 'agent:running'
  | 'agent:task:start'
  | 'agent:task:complete'
  | 'agent:lead'
  | 'agent:leads:batch'
  | 'agent:confidence'
  | 'agent:paused'
  | 'agent:resumed'
  | 'agent:completed'
  | 'agent:stopped'
  | 'agent:error';

export interface SSEEvent<T = unknown> {
  id: string;
  type: SSEEventType;
  agentId: string;
  timestamp: number;
  data: T;
}

export type EventEmitter = (event: SSEEvent) => void;

// ============= Retry Configuration =============

export interface RetryConfig {
  maxRetries: number;
  backoffMs: number[];
  retryableErrors: string[];
  nonRetryableErrors: string[];
}

export const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxRetries: 3,
  backoffMs: [1000, 2000, 4000],
  retryableErrors: [
    'ECONNRESET',
    'ETIMEDOUT',
    'rate_limited',
    'service_unavailable',
    'ENOTFOUND',
    'ECONNREFUSED',
  ],
  nonRetryableErrors: [
    'invalid_api_key',
    'quota_exceeded',
    'unauthorized',
    'forbidden',
    'not_found',
  ],
};

// ============= Agent Configuration =============

export interface AgentConfig {
  maxIterations: number;
  maxLeads: number;
  confidenceTarget: number;
  timeoutMs: number;
  parallelism: number;
  retryConfig: RetryConfig;
}

export const DEFAULT_AGENT_CONFIG: AgentConfig = {
  maxIterations: 10,
  maxLeads: 100,
  confidenceTarget: 0.75,
  timeoutMs: 120000,
  parallelism: 3,
  retryConfig: DEFAULT_RETRY_CONFIG,
};
