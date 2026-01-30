/**
 * Lead Deduplicator - Merge duplicate leads from multiple sources
 * 
 * Uses fuzzy matching on name, phone, and address to identify duplicates,
 * then merges them into a single lead with the best data from each source.
 */

import type { BusinessLead, DeduplicatedLead } from '../types/index.ts';
import { createLogger, metrics } from '../utils/index.ts';

const logger = createLogger('deduplicator');

interface DeduplicationOptions {
  nameThreshold: number;      // 0-1, how similar names must be
  phoneExactMatch: boolean;   // Require exact phone match
  addressThreshold: number;   // 0-1, how similar addresses must be
  mergeStrategy: 'first' | 'best' | 'merge';
}

const DEFAULT_OPTIONS: DeduplicationOptions = {
  nameThreshold: 0.85,
  phoneExactMatch: true,
  addressThreshold: 0.8,
  mergeStrategy: 'best',
};

/**
 * Normalize text for comparison
 */
function normalize(text: string | undefined): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalize phone number for comparison
 */
function normalizePhone(phone: string | undefined): string {
  if (!phone) return '';
  return phone.replace(/\D/g, '').slice(-10); // Last 10 digits
}

/**
 * Calculate Levenshtein distance between two strings
 */
function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];
  
  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }
  
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  
  return matrix[b.length][a.length];
}

/**
 * Calculate string similarity (0-1)
 */
function similarity(a: string, b: string): number {
  const normA = normalize(a);
  const normB = normalize(b);
  
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  
  const maxLen = Math.max(normA.length, normB.length);
  if (maxLen === 0) return 1;
  
  const distance = levenshteinDistance(normA, normB);
  return 1 - distance / maxLen;
}

/**
 * Check if two leads are duplicates
 */
function areDuplicates(
  lead1: BusinessLead,
  lead2: BusinessLead,
  options: DeduplicationOptions
): boolean {
  // Phone match (strongest signal)
  if (options.phoneExactMatch && lead1.phone && lead2.phone) {
    const phone1 = normalizePhone(lead1.phone);
    const phone2 = normalizePhone(lead2.phone);
    if (phone1 === phone2 && phone1.length >= 10) {
      return true;
    }
  }
  
  // Name similarity
  const nameSim = similarity(lead1.name, lead2.name);
  if (nameSim < options.nameThreshold) {
    return false;
  }
  
  // If names are very similar, check address for confirmation
  if (nameSim >= 0.95) {
    return true; // Very high name similarity is enough
  }
  
  // For medium name similarity, require address match
  if (lead1.address && lead2.address) {
    const addrSim = similarity(lead1.address, lead2.address);
    if (addrSim >= options.addressThreshold) {
      return true;
    }
  }
  
  // Same city/state + similar name
  if (lead1.city && lead2.city && lead1.state && lead2.state) {
    if (
      normalize(lead1.city) === normalize(lead2.city) &&
      lead1.state.toUpperCase() === lead2.state.toUpperCase() &&
      nameSim >= 0.8
    ) {
      return true;
    }
  }
  
  return false;
}

/**
 * Choose the best value between two options
 */
function chooseBest<T>(
  a: T | undefined,
  b: T | undefined,
  aConfidence: number,
  bConfidence: number
): T | undefined {
  if (!a && !b) return undefined;
  if (!a) return b;
  if (!b) return a;
  
  // Prefer the one from a higher-confidence source
  return aConfidence >= bConfidence ? a : b;
}

/**
 * Merge two leads into one
 */
function mergeLeads(
  lead1: BusinessLead,
  lead2: BusinessLead,
  strategy: DeduplicationOptions['mergeStrategy']
): DeduplicatedLead {
  switch (strategy) {
    case 'first':
      return {
        ...lead1,
        sources: [lead1.source, lead2.source],
        mergedFrom: [lead1.id, lead2.id],
      };
      
    case 'best':
      return {
        id: lead1.id,
        name: chooseBest(lead1.name, lead2.name, lead1.confidence, lead2.confidence)!,
        phone: chooseBest(lead1.phone, lead2.phone, lead1.confidence, lead2.confidence),
        email: chooseBest(lead1.email, lead2.email, lead1.confidence, lead2.confidence),
        address: chooseBest(lead1.address, lead2.address, lead1.confidence, lead2.confidence),
        city: chooseBest(lead1.city, lead2.city, lead1.confidence, lead2.confidence),
        state: chooseBest(lead1.state, lead2.state, lead1.confidence, lead2.confidence),
        zip: chooseBest(lead1.zip, lead2.zip, lead1.confidence, lead2.confidence),
        website: chooseBest(lead1.website, lead2.website, lead1.confidence, lead2.confidence),
        rating: chooseBest(lead1.rating, lead2.rating, lead1.confidence, lead2.confidence),
        reviewCount: Math.max(lead1.reviewCount || 0, lead2.reviewCount || 0) || undefined,
        categories: [...new Set([...(lead1.categories || []), ...(lead2.categories || [])])],
        source: lead1.confidence >= lead2.confidence ? lead1.source : lead2.source,
        sourceUrl: lead1.confidence >= lead2.confidence ? lead1.sourceUrl : lead2.sourceUrl,
        confidence: Math.max(lead1.confidence, lead2.confidence),
        extractedAt: new Date(),
        sources: [lead1.source, lead2.source],
        mergedFrom: [lead1.id, lead2.id],
      };
      
    case 'merge':
      // Combine all available data
      return {
        id: lead1.id,
        name: lead1.name || lead2.name,
        phone: lead1.phone || lead2.phone,
        email: lead1.email || lead2.email,
        address: lead1.address || lead2.address,
        city: lead1.city || lead2.city,
        state: lead1.state || lead2.state,
        zip: lead1.zip || lead2.zip,
        website: lead1.website || lead2.website,
        rating: lead1.rating || lead2.rating,
        reviewCount: (lead1.reviewCount || 0) + (lead2.reviewCount || 0) || undefined,
        categories: [...new Set([...(lead1.categories || []), ...(lead2.categories || [])])],
        source: `${lead1.source}+${lead2.source}`,
        sourceUrl: lead1.sourceUrl,
        confidence: (lead1.confidence + lead2.confidence) / 2,
        extractedAt: new Date(),
        sources: [lead1.source, lead2.source],
        mergedFrom: [lead1.id, lead2.id],
      };
  }
}

/**
 * Deduplicate leads from multiple sources
 */
export function deduplicateLeads(
  leads: BusinessLead[],
  options: Partial<DeduplicationOptions> = {}
): DeduplicatedLead[] {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  
  logger.info('Starting deduplication', {
    inputCount: leads.length,
    options: opts,
  });
  
  if (leads.length === 0) {
    return [];
  }
  
  // Group leads by normalized phone (if available) for faster matching
  const phoneGroups = new Map<string, BusinessLead[]>();
  const noPhoneLeads: BusinessLead[] = [];
  
  for (const lead of leads) {
    const normPhone = normalizePhone(lead.phone);
    if (normPhone.length >= 10) {
      const group = phoneGroups.get(normPhone) || [];
      group.push(lead);
      phoneGroups.set(normPhone, group);
    } else {
      noPhoneLeads.push(lead);
    }
  }
  
  const deduped: DeduplicatedLead[] = [];
  const processed = new Set<string>();
  
  // Process phone groups first (fast path)
  for (const [_, group] of phoneGroups) {
    if (group.length === 1) {
      const lead = group[0];
      deduped.push({
        ...lead,
        sources: [lead.source],
        mergedFrom: [lead.id],
      });
      processed.add(group[0].id);
    } else {
      // Merge all leads with same phone
      let merged = {
        ...group[0],
        sources: [group[0].source],
        mergedFrom: [group[0].id],
      } as DeduplicatedLead;
      
      for (let i = 1; i < group.length; i++) {
        merged = mergeLeads(merged, group[i], opts.mergeStrategy);
        processed.add(group[i].id);
      }
      
      deduped.push(merged);
      processed.add(group[0].id);
    }
  }
  
  // Process leads without phones (slower path, O(n²))
  for (let i = 0; i < noPhoneLeads.length; i++) {
    const lead = noPhoneLeads[i];
    if (processed.has(lead.id)) continue;
    
    let current: DeduplicatedLead = {
      ...lead,
      sources: [lead.source],
      mergedFrom: [lead.id],
    };
    
    // Check for duplicates among remaining leads
    for (let j = i + 1; j < noPhoneLeads.length; j++) {
      const other = noPhoneLeads[j];
      if (processed.has(other.id)) continue;
      
      if (areDuplicates(current, other, opts)) {
        current = mergeLeads(current, other, opts.mergeStrategy);
        processed.add(other.id);
      }
    }
    
    // Also check against leads already in deduped (cross-group)
    let mergedWithExisting = false;
    for (let k = 0; k < deduped.length; k++) {
      if (areDuplicates(current, deduped[k], opts)) {
        deduped[k] = mergeLeads(deduped[k], current, opts.mergeStrategy);
        mergedWithExisting = true;
        break;
      }
    }
    
    if (!mergedWithExisting) {
      deduped.push(current);
    }
    
    processed.add(lead.id);
  }
  
  // Sort by confidence descending
  deduped.sort((a, b) => b.confidence - a.confidence);
  
  // Record metrics
  metrics.recordDeduplication(leads.length, deduped.length);
  
  logger.info('Deduplication complete', {
    inputCount: leads.length,
    outputCount: deduped.length,
    duplicatesRemoved: leads.length - deduped.length,
    dedupeRate: ((leads.length - deduped.length) / leads.length * 100).toFixed(1) + '%',
  });
  
  return deduped;
}

/**
 * Find potential duplicates in a list (for review)
 */
export function findPotentialDuplicates(
  leads: BusinessLead[],
  options: Partial<DeduplicationOptions> = {}
): Array<{ lead1: BusinessLead; lead2: BusinessLead; similarity: number }> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const duplicates: Array<{ lead1: BusinessLead; lead2: BusinessLead; similarity: number }> = [];
  
  for (let i = 0; i < leads.length; i++) {
    for (let j = i + 1; j < leads.length; j++) {
      if (areDuplicates(leads[i], leads[j], opts)) {
        duplicates.push({
          lead1: leads[i],
          lead2: leads[j],
          similarity: similarity(leads[i].name, leads[j].name),
        });
      }
    }
  }
  
  return duplicates.sort((a, b) => b.similarity - a.similarity);
}
