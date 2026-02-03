/**
 * Campaign System Types
 * 
 * Comprehensive type definitions for campaign management,
 * ICP (Ideal Customer Profile), and automation.
 */

// ============= Campaign Types =============

export type CampaignStatus = 
  | 'draft'      // Created but not started
  | 'scheduled'  // Waiting for start time
  | 'running'    // Actively searching
  | 'paused'     // Temporarily stopped, can resume
  | 'completed'  // Finished successfully
  | 'stopped'    // User stopped manually
  | 'failed';    // Error occurred

export type CampaignPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface CampaignSchedule {
  // When to run
  startTime?: Date;           // When to start (null = immediately)
  endTime?: Date;             // When to stop (null = run until complete)
  
  // Activity patterns for natural behavior
  activeHours?: {
    start: number;            // Hour of day (0-23) to start activity
    end: number;              // Hour of day (0-23) to end activity
    timezone: string;         // e.g., 'America/Los_Angeles'
  };
  
  // Pacing controls
  minDelayBetweenSearchesMs: number;  // Minimum delay between searches
  maxDelayBetweenSearchesMs: number;  // Maximum delay for randomization
  maxSearchesPerHour: number;          // Rate limit
  maxSearchesPerDay: number;           // Daily limit
  
  // Continuous operation
  runContinuously: boolean;            // Keep running after initial search
  refreshIntervalHours?: number;       // How often to re-run in continuous mode
}

export interface CampaignTargeting {
  // Query parameters
  query: string;                       // The search query
  locations: string[];                 // Target locations (e.g., ["Austin, TX", "Dallas, TX"])
  businessTypes?: string[];            // Types of businesses
  roles?: string[];                    // Roles to find (for people search)
  industries?: string[];               // Target industries
  
  // Lead requirements
  minRating?: number;                  // Minimum business rating
  requireEmail: boolean;               // Must have email
  requirePhone: boolean;               // Must have phone
  
  // Exclusions
  excludeCompanies?: string[];         // Companies to skip
  excludeDomains?: string[];           // Email domains to skip
}

export interface CampaignGoals {
  targetLeadCount: number;             // How many leads we want
  minConfidence: number;               // Minimum confidence threshold (0-1)
  maxDuplicateRatio: number;           // Max acceptable duplicate ratio
}

export interface CampaignMetrics {
  leadsFound: number;
  leadsWithEmail: number;
  leadsWithPhone: number;
  searchesRun: number;
  sourcesUsed: string[];
  averageConfidence: number;
  duplicatesRemoved: number;
  errorsEncountered: number;
  lastSearchAt?: Date;
  estimatedCompletion?: Date;
}

export interface CampaignLead {
  id: string;
  campaignId: string;
  name: string;
  email?: string;
  phone?: string;
  title?: string;
  company?: string;
  website?: string;
  address?: string;
  city?: string;
  state?: string;
  rating?: number;
  reviewCount?: number;
  linkedinUrl?: string;
  source: string;
  confidence: number;
  foundAt: Date;
  enrichedAt?: Date;
  metadata?: Record<string, unknown>;
}

export interface Campaign {
  id: string;
  userId: string;
  name: string;
  description?: string;
  
  // Configuration
  targeting: CampaignTargeting;
  schedule: CampaignSchedule;
  goals: CampaignGoals;
  icpId?: string;                      // Link to ICP profile
  priority: CampaignPriority;
  
  // State
  status: CampaignStatus;
  metrics: CampaignMetrics;
  leads: CampaignLead[];
  
  // Timestamps
  createdAt: Date;
  updatedAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  lastRunAt?: Date;
  
  // Error tracking
  lastError?: string;
  errorCount: number;
  
  // Automation state
  nextScheduledRun?: Date;
  runHistory: CampaignRunRecord[];
}

export interface CampaignRunRecord {
  id: string;
  startedAt: Date;
  completedAt?: Date;
  leadsFound: number;
  searchesRun: number;
  errors: string[];
  status: 'running' | 'completed' | 'failed' | 'stopped';
}

// ============= ICP (Ideal Customer Profile) Types =============

export interface ICPCompanyProfile {
  industries: string[];
  companySize?: {
    min?: number;
    max?: number;
  };
  revenue?: {
    min?: number;
    max?: number;
    currency: string;
  };
  fundingStage?: string[];             // e.g., ['seed', 'series-a']
  techStack?: string[];                // Technologies they use
  locations?: string[];
  keywords?: string[];                 // Keywords that indicate fit
}

export interface ICPPersonProfile {
  titles: string[];                    // Target job titles
  seniority: string[];                 // e.g., ['c-level', 'vp', 'director']
  departments: string[];               // e.g., ['engineering', 'marketing']
}

export interface ICPProduct {
  name: string;
  description: string;
  category: string;
  valueProps: string[];                // Key value propositions
  useCases: string[];                  // Use cases for messaging
  competitors?: string[];
  pricing?: {
    model: string;
    range?: string;
  };
}

export interface ICP {
  id: string;
  userId: string;
  name: string;
  description?: string;
  
  // The product/service being sold
  product: ICPProduct;
  
  // Target company profile
  company: ICPCompanyProfile;
  
  // Target person profile
  person: ICPPersonProfile;
  
  // Messaging guidance
  messaging?: {
    painPoints: string[];
    objections: string[];
    talkingPoints: string[];
  };
  
  // Metadata
  createdAt: Date;
  updatedAt: Date;
  isDefault: boolean;
}

// ============= Campaign Events =============

export type CampaignEventType =
  | 'created'
  | 'started'
  | 'paused'
  | 'resumed'
  | 'stopped'
  | 'completed'
  | 'failed'
  | 'lead_found'
  | 'search_started'
  | 'search_completed'
  | 'schedule_changed'
  | 'targeting_changed'
  | 'error';

export interface CampaignEvent {
  id: string;
  campaignId: string;
  type: CampaignEventType;
  message: string;
  data?: Record<string, unknown>;
  timestamp: Date;
}

// ============= Campaign Commands (for Chat) =============

export type CampaignCommand =
  | 'create'
  | 'list'
  | 'get'
  | 'update'
  | 'delete'
  | 'start'
  | 'pause'
  | 'resume'
  | 'stop'
  | 'status'
  | 'leads'
  | 'export';

export interface ParsedCampaignCommand {
  command: CampaignCommand;
  campaignId?: string;
  campaignName?: string;
  params?: Record<string, unknown>;
}

// ============= Create/Update DTOs =============

export interface CreateCampaignInput {
  name: string;
  description?: string;
  targeting: Partial<CampaignTargeting> & { query: string };
  schedule?: Partial<CampaignSchedule>;
  goals?: Partial<CampaignGoals>;
  icpId?: string;
  priority?: CampaignPriority;
  startImmediately?: boolean;
}

export interface UpdateCampaignInput {
  name?: string;
  description?: string;
  targeting?: Partial<CampaignTargeting>;
  schedule?: Partial<CampaignSchedule>;
  goals?: Partial<CampaignGoals>;
  icpId?: string;
  priority?: CampaignPriority;
}

export interface CreateICPInput {
  name: string;
  description?: string;
  product: ICPProduct;
  company?: Partial<ICPCompanyProfile>;
  person?: Partial<ICPPersonProfile>;
  messaging?: ICP['messaging'];
  isDefault?: boolean;
}

// ============= Default Values =============

export const DEFAULT_SCHEDULE: CampaignSchedule = {
  minDelayBetweenSearchesMs: 5000,
  maxDelayBetweenSearchesMs: 15000,
  maxSearchesPerHour: 30,
  maxSearchesPerDay: 200,
  runContinuously: false,
};

export const DEFAULT_GOALS: CampaignGoals = {
  targetLeadCount: 100,
  minConfidence: 0.6,
  maxDuplicateRatio: 0.3,
};

export const DEFAULT_TARGETING: Omit<CampaignTargeting, 'query' | 'locations'> = {
  requireEmail: false,
  requirePhone: false,
};
