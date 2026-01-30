/**
 * Result Aggregator - Deduplicate and merge leads from multiple sources
 * 
 * Features:
 * - Fuzzy matching for business names
 * - Phone/email normalization
 * - Confidence scoring for merged data
 * - Source attribution tracking
 */

import type { BusinessLead, DeduplicatedLead } from '../types/index.ts';
import { createLogger, metrics } from '../utils/index.ts';

const logger = createLogger('result-aggregator');

/**
 * Normalize a phone number for comparison
 */
function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10); // Last 10 digits
}

/**
 * Normalize an email for comparison
 */
function normalizeEmail(email: string): string {
  return email.toLowerCase().trim();
}

/**
 * Normalize a business name for comparison
 */
function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b(inc|llc|ltd|corp|co|company|enterprises?|services?|solutions?)\b/g, '')
    .trim();
}

/**
 * Calculate similarity between two strings (0-1)
 * Uses a simple token overlap algorithm
 */
function calculateSimilarity(a: string, b: string): number {
  const tokensA = new Set(a.split(/\s+/));
  const tokensB = new Set(b.split(/\s+/));
  
  let overlap = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) overlap++;
  }
  
  const maxLen = Math.max(tokensA.size, tokensB.size);
  return maxLen > 0 ? overlap / maxLen : 0;
}

/**
 * Check if two leads are duplicates
 */
function areDuplicates(a: BusinessLead, b: BusinessLead, threshold = 0.7): boolean {
  // Exact phone match
  if (a.phone && b.phone) {
    const phoneA = normalizePhone(a.phone);
    const phoneB = normalizePhone(b.phone);
    if (phoneA && phoneB && phoneA === phoneB) {
      return true;
    }
  }
  
  // Exact email match
  if (a.email && b.email) {
    const emailA = normalizeEmail(a.email);
    const emailB = normalizeEmail(b.email);
    if (emailA === emailB) {
      return true;
    }
  }
  
  // Website match
  if (a.website && b.website) {
    const domainA = extractDomain(a.website);
    const domainB = extractDomain(b.website);
    if (domainA && domainB && domainA === domainB) {
      return true;
    }
  }
  
  // Name + city match with high similarity
  const nameA = normalizeName(a.name);
  const nameB = normalizeName(b.name);
  const nameSimilarity = calculateSimilarity(nameA, nameB);
  
  if (nameSimilarity >= threshold) {
    // Check city match for higher confidence
    const cityA = (a.city || '').toLowerCase();
    const cityB = (b.city || '').toLowerCase();
    if (cityA && cityB && cityA === cityB) {
      return true;
    }
    // Very high name similarity without city can still be a match
    if (nameSimilarity >= 0.9) {
      return true;
    }
  }
  
  return false;
}

/**
 * Extract domain from URL
 */
function extractDomain(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Merge two leads, preferring more complete data
 */
function mergeLeads(leads: BusinessLead[]): DeduplicatedLead {
  // Sort by confidence (higher first) to prefer higher quality data
  const sorted = [...leads].sort((a, b) => (b.confidence || 0) - (a.confidence || 0));
  
  const primary = sorted[0];
  const merged: DeduplicatedLead = {
    ...primary,
    sources: [],
    mergedFrom: [],
  };
  
  // Merge data from all leads, preferring non-empty values from higher confidence leads
  for (const lead of sorted) {
    merged.sources.push(lead.source);
    merged.mergedFrom.push(lead.id);
    
    // Fill in missing data from other sources
    if (!merged.phone && lead.phone) merged.phone = lead.phone;
    if (!merged.email && lead.email) merged.email = lead.email;
    if (!merged.address && lead.address) merged.address = lead.address;
    if (!merged.website && lead.website) merged.website = lead.website;
    if (!merged.rating && lead.rating) merged.rating = lead.rating;
    if ((!merged.reviewCount || merged.reviewCount === 0) && lead.reviewCount) {
      merged.reviewCount = lead.reviewCount;
    }
    
    // Merge categories
    if (lead.categories) {
      const existingCats = new Set(merged.categories || []);
      for (const cat of lead.categories) {
        existingCats.add(cat);
      }
      merged.categories = Array.from(existingCats);
    }
  }
  
  // Recalculate confidence based on number of sources
  const sourceBonus = Math.min(0.2, (merged.sources.length - 1) * 0.05);
  merged.confidence = Math.min(1, primary.confidence + sourceBonus);
  
  // Deduplicate sources
  merged.sources = [...new Set(merged.sources)];
  merged.mergedFrom = [...new Set(merged.mergedFrom)];
  
  return merged;
}

export interface AggregationOptions {
  deduplicationThreshold: number;
  minConfidence: number;
  sortBy: 'confidence' | 'rating' | 'reviews' | 'name';
  sortOrder: 'asc' | 'desc';
  limit?: number;
}

const DEFAULT_OPTIONS: AggregationOptions = {
  deduplicationThreshold: 0.7,
  minConfidence: 0.3,
  sortBy: 'confidence',
  sortOrder: 'desc',
};

/**
 * Aggregate and deduplicate leads from multiple sources
 */
export function aggregateLeads(
  leads: BusinessLead[],
  options: Partial<AggregationOptions> = {}
): DeduplicatedLead[] {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  
  logger.info('Aggregating leads', {
    inputCount: leads.length,
    threshold: opts.deduplicationThreshold,
  });
  
  if (leads.length === 0) {
    return [];
  }
  
  // Filter by minimum confidence
  const filtered = leads.filter(l => l.confidence >= opts.minConfidence);
  
  // Group duplicates
  const groups: BusinessLead[][] = [];
  const assigned = new Set<string>();
  
  for (let i = 0; i < filtered.length; i++) {
    const lead = filtered[i];
    
    if (assigned.has(lead.id)) continue;
    
    const group: BusinessLead[] = [lead];
    assigned.add(lead.id);
    
    // Find all duplicates of this lead
    for (let j = i + 1; j < filtered.length; j++) {
      const other = filtered[j];
      
      if (assigned.has(other.id)) continue;
      
      if (areDuplicates(lead, other, opts.deduplicationThreshold)) {
        group.push(other);
        assigned.add(other.id);
      }
    }
    
    groups.push(group);
  }
  
  // Merge each group
  const deduplicated = groups.map(group => mergeLeads(group));
  
  // Sort results
  deduplicated.sort((a, b) => {
    let aVal: number | string, bVal: number | string;
    
    switch (opts.sortBy) {
      case 'rating':
        aVal = a.rating || 0;
        bVal = b.rating || 0;
        break;
      case 'reviews':
        aVal = a.reviewCount || 0;
        bVal = b.reviewCount || 0;
        break;
      case 'name':
        aVal = a.name.toLowerCase();
        bVal = b.name.toLowerCase();
        break;
      default:
        aVal = a.confidence;
        bVal = b.confidence;
    }
    
    if (typeof aVal === 'string' && typeof bVal === 'string') {
      return opts.sortOrder === 'asc' 
        ? aVal.localeCompare(bVal) 
        : bVal.localeCompare(aVal);
    }
    
    return opts.sortOrder === 'asc' 
      ? (aVal as number) - (bVal as number) 
      : (bVal as number) - (aVal as number);
  });
  
  // Apply limit
  const result = opts.limit ? deduplicated.slice(0, opts.limit) : deduplicated;
  
  // Record metrics
  metrics.recordDeduplication(leads.length, result.length);
  
  logger.info('Aggregation complete', {
    inputCount: leads.length,
    outputCount: result.length,
    duplicatesRemoved: leads.length - result.length,
    multiSourceLeads: result.filter(l => l.sources.length > 1).length,
  });
  
  return result;
}

/**
 * Quick stats about aggregated results
 */
export function getAggregationStats(leads: DeduplicatedLead[]): {
  total: number;
  withEmail: number;
  withPhone: number;
  withWebsite: number;
  withRating: number;
  avgConfidence: number;
  multiSourceCount: number;
} {
  return {
    total: leads.length,
    withEmail: leads.filter(l => l.email).length,
    withPhone: leads.filter(l => l.phone).length,
    withWebsite: leads.filter(l => l.website).length,
    withRating: leads.filter(l => l.rating).length,
    avgConfidence: leads.length > 0 
      ? leads.reduce((sum, l) => sum + l.confidence, 0) / leads.length 
      : 0,
    multiSourceCount: leads.filter(l => l.sources.length > 1).length,
  };
}

/**
 * Filter leads by criteria
 */
export function filterLeads(
  leads: DeduplicatedLead[],
  filters: {
    minRating?: number;
    hasEmail?: boolean;
    hasPhone?: boolean;
    hasWebsite?: boolean;
    categories?: string[];
    cities?: string[];
  }
): DeduplicatedLead[] {
  return leads.filter(lead => {
    if (filters.minRating !== undefined && (lead.rating || 0) < filters.minRating) {
      return false;
    }
    if (filters.hasEmail && !lead.email) {
      return false;
    }
    if (filters.hasPhone && !lead.phone) {
      return false;
    }
    if (filters.hasWebsite && !lead.website) {
      return false;
    }
    if (filters.categories && filters.categories.length > 0) {
      const leadCats = new Set(lead.categories || []);
      if (!filters.categories.some(c => leadCats.has(c))) {
        return false;
      }
    }
    if (filters.cities && filters.cities.length > 0) {
      const leadCity = (lead.city || '').toLowerCase();
      if (!filters.cities.some(c => c.toLowerCase() === leadCity)) {
        return false;
      }
    }
    return true;
  });
}
