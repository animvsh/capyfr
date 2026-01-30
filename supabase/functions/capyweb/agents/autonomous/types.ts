/**
 * Autonomous Agent Types
 * Core type definitions for the intelligent contact discovery system
 */

// ============= Core Agent Types =============

export interface AgentThought {
  timestamp: Date;
  reasoning: string;      // Why am I doing this?
  action: string;         // What am I going to do?
  observation: string;    // What did I learn?
  nextStep: string;       // What should I do next?
  confidence: number;     // 0-1 confidence in this thought
}

export interface AgentState {
  query: ProspectQuery;
  thoughts: AgentThought[];
  discoveredSources: string[];
  foundContacts: Prospect[];
  failedApproaches: FailedApproach[];
  confidenceScore: number;
  phase: AgentPhase;
  startTime: Date;
  metrics: AgentMetrics;
}

export type AgentPhase = 
  | 'planning'
  | 'researching'
  | 'extracting'
  | 'verifying'
  | 'enriching'
  | 'synthesizing'
  | 'complete'
  | 'failed';

export interface AgentMetrics {
  tacticAttempts: number;
  tacticSuccesses: number;
  sourcesDiscovered: number;
  contactsFound: number;
  contactsVerified: number;
  apiCalls: number;
  totalDurationMs: number;
}

// ============= Query Types =============

export interface ProspectQuery {
  rawQuery: string;
  targetRole?: string;         // "CEO", "VP of Sales", "Founder"
  targetIndustry?: string;     // "tech", "healthcare", "real estate"
  targetCompanySize?: CompanySize;
  targetFundingStage?: FundingStage;
  targetLocation?: Location;
  companyName?: string;        // Specific company if known
  keywords?: string[];         // Additional search terms
  excludeKeywords?: string[];  // Terms to avoid
  desiredCount: number;        // How many contacts to find
  requireEmail: boolean;
  requirePhone: boolean;
  freshnessRequirement?: DataFreshness;
}

export type CompanySize = 'startup' | 'small' | 'medium' | 'large' | 'enterprise';
export type FundingStage = 'pre-seed' | 'seed' | 'series-a' | 'series-b' | 'series-c+' | 'public';
export type DataFreshness = 'real-time' | 'recent' | 'any';

export interface Location {
  city?: string;
  state?: string;
  country: string;
  radius?: number; // miles
}

// ============= Contact/Prospect Types =============

export interface Prospect {
  id: string;
  
  // Personal info
  firstName?: string;
  lastName?: string;
  fullName: string;
  title?: string;
  email?: string;
  phone?: string;
  linkedInUrl?: string;
  twitterHandle?: string;
  
  // Company info
  companyName?: string;
  companyWebsite?: string;
  companyIndustry?: string;
  companySize?: CompanySize;
  companyFunding?: FundingStage;
  companyLocation?: Location;
  
  // Metadata
  sources: ProspectSource[];
  confidence: number;
  verificationStatus: VerificationStatus;
  dataFreshness: Date;
  rawData?: Record<string, unknown>;
  
  // Agent reasoning
  discoveryPath: string;  // How we found this person
}

export interface ProspectSource {
  name: string;
  url: string;
  tactic: string;
  extractedAt: Date;
  dataPoints: string[];  // What we got from this source
  confidence: number;
}

export type VerificationStatus = 
  | 'unverified'
  | 'email-verified'
  | 'partially-verified'
  | 'fully-verified'
  | 'bounced';

// ============= Tactic Types =============

export interface Tactic {
  id: string;
  name: string;
  description: string;
  category: TacticCategory;
  estimatedDuration: number;  // ms
  successProbability: number; // 0-1 based on historical data
  dataRichness: number;       // 0-1 how much data it typically yields
  
  // Conditions for when this tactic is useful
  bestFor: TacticCondition[];
  requirements: TacticRequirement[];
}

export type TacticCategory = 
  | 'search'          // Web searches
  | 'directory'       // Business/professional directories
  | 'social'          // Social media platforms
  | 'database'        // Structured databases (Crunchbase, SEC)
  | 'scraping'        // Website scraping
  | 'verification'    // Email/phone verification
  | 'enrichment'      // Data enrichment services
  | 'archive';        // Historical/cached data

export interface TacticCondition {
  type: 'industry' | 'role' | 'companySize' | 'location' | 'fundingStage';
  values: string[];
  boost: number;  // How much to boost this tactic's priority
}

export interface TacticRequirement {
  type: 'api_key' | 'prerequisite_data' | 'rate_limit';
  description: string;
  required: boolean;
}

export interface TacticResult {
  tacticId: string;
  tacticName: string;
  success: boolean;
  prospects: Prospect[];
  error?: string;
  metrics: TacticMetrics;
  rawData?: unknown;
}

export interface TacticMetrics {
  startTime: Date;
  endTime: Date;
  durationMs: number;
  requestsMade: number;
  dataPointsExtracted: number;
  prospectsFound: number;
}

// ============= Strategy Types =============

export interface SearchStrategy {
  query: ProspectQuery;
  tactics: PlannedTactic[];
  estimatedDuration: number;
  confidenceEstimate: number;
  reasoning: string;
}

export interface PlannedTactic {
  tactic: Tactic;
  priority: number;
  parameters: Record<string, unknown>;
  reasoning: string;
  dependsOn?: string[];  // Tactic IDs this depends on
  fallback?: string;     // Alternative tactic if this fails
}

// ============= Memory Types =============

export interface AgentMemory {
  queryPatterns: QueryPattern[];
  tacticPerformance: TacticPerformanceRecord[];
  industryInsights: IndustryInsight[];
  successfulStrategies: SuccessfulStrategy[];
}

export interface QueryPattern {
  pattern: string;  // Regex or template
  bestTactics: string[];
  avgSuccessRate: number;
  sampleSize: number;
  lastUpdated: Date;
}

export interface TacticPerformanceRecord {
  tacticId: string;
  queryType: string;
  successCount: number;
  failureCount: number;
  avgProspectsFound: number;
  avgDurationMs: number;
  lastUsed: Date;
}

export interface IndustryInsight {
  industry: string;
  bestSources: string[];
  commonDirectories: string[];
  commonTitles: string[];
  emailPatterns: string[];
  notes: string[];
}

export interface SuccessfulStrategy {
  queryHash: string;
  tactics: string[];
  prospectsFound: number;
  successRate: number;
  timestamp: Date;
}

// ============= Failure Tracking =============

export interface FailedApproach {
  tacticId: string;
  tacticName: string;
  error: string;
  timestamp: Date;
  context: Record<string, unknown>;
  shouldRetry: boolean;
  retryAfter?: Date;
}

// ============= Agent Configuration =============

export interface AutonomousAgentConfig {
  maxTactics: number;          // Max tactics to try
  maxDuration: number;         // Max total time (ms)
  minConfidence: number;       // Min confidence to accept a contact
  concurrency: number;         // Parallel tactic execution
  enableLearning: boolean;     // Store successful patterns
  verbose: boolean;            // Log detailed reasoning
  
  // API Keys (optional, tactics will be skipped if missing)
  geminiApiKey?: string;
  braveApiKey?: string;
  hunterApiKey?: string;
  clearbitApiKey?: string;
}

export const DEFAULT_AGENT_CONFIG: AutonomousAgentConfig = {
  maxTactics: 15,
  maxDuration: 120000,  // 2 minutes
  minConfidence: 0.6,
  concurrency: 3,
  enableLearning: true,
  verbose: true,
};
