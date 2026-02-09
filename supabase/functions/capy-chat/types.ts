/**
 * CAPY BRAIN Types - Core type definitions for the intelligent prospecting agent
 */

// ============= Core Types =============

export interface Business {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  website?: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  rating?: number;
  reviewCount?: number;
  categories?: string[];
  source: string;
  sourceUrl?: string;
  confidence: number;
  extractedAt: Date;
  rawData?: Record<string, unknown>;
}

export interface Person {
  id: string;
  name: string;
  title?: string;
  company?: string;
  email?: string;
  phone?: string;
  linkedinUrl?: string;
  twitterUrl?: string;
  bio?: string;
  confidence: number;
  source: string;
  extractedAt: Date;
}

export interface Filing {
  businessName: string;
  entityType: string;
  status: string;
  filingDate?: Date;
  registeredAgent?: string;
  ownerNames?: string[];
  state: string;
  filingNumber?: string;
  source: string;
}

export interface Speaker {
  name: string;
  title?: string;
  company?: string;
  bio?: string;
  linkedinUrl?: string;
  twitterUrl?: string;
  email?: string;
  conference: string;
  year?: number;
  topic?: string;
  source: string;
}

export interface Contacts {
  emails: string[];
  phones: string[];
  linkedinUrls: string[];
  twitterUrls: string[];
  facebookUrls: string[];
  teamPageUrls: string[];
}

// ============= Investigation Types =============

export type StatusType = 'thinking' | 'acting' | 'observing' | 'reflecting' | 'complete' | 'error';

export interface StatusCallback {
  (type: StatusType, message: string, data?: Record<string, unknown>): void;
}

export type SourceType = 
  | 'yelp'
  | 'google_maps'
  | 'yellow_pages'
  | 'linkedin'
  | 'apollo'
  | 'crunchbase'
  | 'business_registry'
  | 'website'
  | 'conference'
  | 'web_search'
  | 'hunter';

export interface Action {
  source: SourceType;
  query: string;
  params?: Record<string, unknown>;
  reason: string;
}

export interface Thought {
  summary: string;
  reasoning: string;
  nextAction: Action | null;
  confidence: number;
  shouldStop: boolean;
  clarificationQuestion?: string;
}

export interface Observation {
  source: SourceType;
  results: Array<Business | Person | Filing | Speaker>;
  success: boolean;
  error?: string;
  duration: number;
}

export interface Reflection {
  summary: string;
  shouldStop: boolean;
  shouldPivot: boolean;
  newStrategy?: string;
  confidenceLevel: number;
  leadsFound: number;
  qualityAssessment: 'low' | 'medium' | 'high';
}

export interface InvestigationState {
  originalQuery: string;
  parsedIntent: QueryIntent;
  sourcesTried: SourceType[];
  observations: Observation[];
  leads: Array<Business | Person>;
  currentConfidence: number;
  iterations: number;
  startTime: Date;
}

export interface InvestigationResult {
  success: boolean;
  query: string;
  leads: Array<Business | Person>;
  totalFound: number;
  sourcesTried: SourceType[];
  reasoning: string[];
  duration: number;
  confidence: number;
  warnings?: string[];
  clarificationQuestion?: string;
}

// ============= Query Intent Types =============

export type QueryIntent = 
  | 'discover_businesses'
  | 'discover_people'
  | 'find_owners'
  | 'find_by_role'
  | 'enrich_leads'
  | 'general_search'
  | 'send_email'
  | 'read_emails'
  | 'search_emails'
  | 'email_outreach';

export interface ParsedQuery {
  intent: QueryIntent;
  businessType?: string;
  role?: string;
  location?: {
    city?: string;
    state?: string;
    country?: string;
    region?: string;
  };
  industry?: string;
  modifiers: string[];
  targetAudience?: string;
  rawQuery: string;
}

// ============= Chat Types =============

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ChatRequest {
  sessionId: string;
  userId: string;
  message: string;
  conversationHistory?: ChatMessage[];
  stream?: boolean;
}

export interface StreamEvent {
  type: 'status' | 'thinking' | 'acting' | 'observing' | 'reflecting' | 'lead' | 'complete' | 'error';
  data: unknown;
  timestamp: number;
}

// ============= Config Types =============

export interface BrainConfig {
  maxIterations: number;
  maxLeads: number;
  confidenceThreshold: number;
  timeoutMs: number;
  model: string;
  temperature: number;
}

export const DEFAULT_BRAIN_CONFIG: BrainConfig = {
  maxIterations: 8,
  maxLeads: 50,
  confidenceThreshold: 0.7,
  timeoutMs: 120000,
  model: 'gemini-1.5-flash',
  temperature: 0.3,
};
