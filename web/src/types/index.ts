// Lead types matching backend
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
  confidence: number;
  extractedAt: string;
}

export interface DeduplicatedLead extends BusinessLead {
  sources: string[];
  mergedFrom: string[];
}

export interface ParsedQuery {
  industry: string;
  businessType: string;
  location: {
    city?: string;
    state?: string;
    region?: string;
    country: string;
  };
  modifiers: string[];
  intent: string;
  rawQuery: string;
}

export interface CapyWebResponse {
  success: boolean;
  query: ParsedQuery;
  leads: DeduplicatedLead[];
  metrics: {
    totalFound: number;
    afterDedup: number;
    sourcesUsed: string[];
    processingTimeMs: number;
  };
  errors?: Array<{
    source: string;
    error: string;
  }>;
}

// SSE Event types
export type StreamEventType = 
  | 'start' 
  | 'parsed' 
  | 'sources' 
  | 'lead' 
  | 'progress' 
  | 'complete' 
  | 'error';

export interface StreamEvent {
  type: StreamEventType;
  data: unknown;
}

export interface StartEvent {
  traceId: string;
}

export interface SourcesEvent {
  count: number;
  sources: string[];
}

export interface ProgressEvent {
  completed: number;
  total: number;
  source?: string;
}

export interface CompleteEvent {
  leads: DeduplicatedLead[];
  stats: {
    totalOriginal: number;
    afterDedup: number;
    bySource: Record<string, number>;
  };
  processingTimeMs: number;
}

// UI State
export interface DiscoveryState {
  status: 'idle' | 'discovering' | 'complete' | 'error';
  query: string;
  parsedQuery?: ParsedQuery;
  sources: string[];
  leads: DeduplicatedLead[];
  progress: {
    completed: number;
    total: number;
    currentSource?: string;
  };
  startTime?: number;
  endTime?: number;
  error?: string;
}

// Data Sources
export interface DataSource {
  id: string;
  name: string;
  icon: string;
  enabled: boolean;
  hasApiKey: boolean;
  usageLimit?: number;
  usageCount?: number;
}
