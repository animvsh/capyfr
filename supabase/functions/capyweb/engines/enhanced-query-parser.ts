/**
 * Enhanced Query Parser - Advanced NLP for complex queries
 * 
 * Features:
 * - Multi-location queries ("IT consultants in SF and LA")
 * - Industry synonyms ("tech" = "IT" = "software")
 * - Company size preferences ("enterprise", "small business")
 * - Budget/pricing signals ("affordable", "premium")
 */

import type { ParsedQuery } from '../types/index.ts';
import { createLogger, queryCache, cacheKey } from '../utils/index.ts';

const logger = createLogger('enhanced-query-parser');

// ============= Extended Types =============

export interface EnhancedParsedQuery extends ParsedQuery {
  // Multi-location support
  locations: Array<{
    city?: string;
    state?: string;
    region?: string;
    country: string;
  }>;
  
  // Company preferences
  companySize?: 'startup' | 'small' | 'medium' | 'enterprise' | 'any';
  employeeRange?: { min?: number; max?: number };
  
  // Budget signals
  budgetLevel?: 'budget' | 'mid-range' | 'premium' | 'enterprise';
  priceSignals: string[];
  
  // Industry expansion
  industryAliases: string[];
  relatedIndustries: string[];
  
  // Query confidence
  parseConfidence: number;
}

// ============= Industry Synonym Map =============

const INDUSTRY_SYNONYMS: Record<string, string[]> = {
  // Technology
  'technology': ['tech', 'it', 'software', 'digital', 'computer', 'computing', 'information technology'],
  'software': ['software development', 'app', 'application', 'saas', 'programming', 'coding'],
  'it consulting': ['it consultants', 'technology consulting', 'tech consulting', 'it services', 'managed it'],
  'cybersecurity': ['cyber security', 'infosec', 'information security', 'security', 'network security'],
  'web development': ['web dev', 'website development', 'web design', 'frontend', 'full stack'],
  'data': ['data science', 'analytics', 'big data', 'data engineering', 'business intelligence', 'bi'],
  'ai': ['artificial intelligence', 'machine learning', 'ml', 'deep learning', 'ai/ml'],
  'cloud': ['cloud computing', 'cloud services', 'aws', 'azure', 'gcp', 'cloud infrastructure'],
  
  // Marketing
  'marketing': ['digital marketing', 'advertising', 'promotion', 'branding', 'growth'],
  'seo': ['search engine optimization', 'search marketing', 'organic marketing'],
  'social media': ['smm', 'social media marketing', 'social media management'],
  'content': ['content marketing', 'content creation', 'copywriting', 'content strategy'],
  'pr': ['public relations', 'communications', 'media relations', 'publicity'],
  
  // Finance
  'accounting': ['accountant', 'bookkeeping', 'cpa', 'tax', 'financial accounting'],
  'finance': ['financial services', 'financial advisory', 'wealth management', 'investment'],
  'banking': ['bank', 'credit union', 'financial institution'],
  'insurance': ['insurer', 'underwriting', 'risk management'],
  
  // Legal
  'legal': ['law', 'lawyer', 'attorney', 'law firm', 'legal services'],
  'corporate law': ['business law', 'commercial law', 'business attorney'],
  'ip': ['intellectual property', 'patent', 'trademark', 'copyright'],
  
  // Healthcare
  'healthcare': ['health', 'medical', 'health services', 'wellness'],
  'medical': ['physician', 'doctor', 'clinic', 'healthcare provider'],
  'mental health': ['therapy', 'counseling', 'psychology', 'psychiatry'],
  'dental': ['dentist', 'dentistry', 'orthodontics'],
  
  // Manufacturing
  'manufacturing': ['manufacturer', 'production', 'fabrication', 'industrial'],
  'automotive': ['auto', 'car', 'vehicle', 'automobile'],
  'electronics': ['electronic', 'components', 'semiconductor', 'hardware'],
  
  // Real Estate
  'real estate': ['realtor', 'property', 'realty', 'real estate agent', 'broker'],
  'commercial real estate': ['cre', 'commercial property', 'office space', 'retail space'],
  
  // Construction
  'construction': ['contractor', 'builder', 'building', 'development'],
  'general contractor': ['gc', 'general construction', 'construction management'],
};

// Flatten synonyms for reverse lookup
const SYNONYM_TO_CANONICAL: Map<string, string> = new Map();
for (const [canonical, synonyms] of Object.entries(INDUSTRY_SYNONYMS)) {
  SYNONYM_TO_CANONICAL.set(canonical.toLowerCase(), canonical);
  for (const syn of synonyms) {
    SYNONYM_TO_CANONICAL.set(syn.toLowerCase(), canonical);
  }
}

// ============= Company Size Patterns =============

const SIZE_PATTERNS: Array<{ pattern: RegExp; size: EnhancedParsedQuery['companySize']; range?: { min?: number; max?: number } }> = [
  // Startup indicators
  { pattern: /\b(startup|startups|early[- ]stage|seed|pre-seed)\b/i, size: 'startup', range: { min: 1, max: 50 } },
  
  // Small business
  { pattern: /\b(small\s*business|smb|boutique|local|mom[- ]and[- ]pop|independent)\b/i, size: 'small', range: { min: 1, max: 100 } },
  { pattern: /\b(1-10|1-50|under\s*50|fewer\s*than\s*50)\s*(employees?|people|staff)?\b/i, size: 'small', range: { min: 1, max: 50 } },
  
  // Medium business
  { pattern: /\b(mid[- ]?size|medium|mid[- ]?market|growing)\b/i, size: 'medium', range: { min: 50, max: 500 } },
  { pattern: /\b(50-200|100-500|51-500)\s*(employees?|people|staff)?\b/i, size: 'medium', range: { min: 50, max: 500 } },
  
  // Enterprise
  { pattern: /\b(enterprise|large|fortune\s*\d+|f500|global|multinational|corporate)\b/i, size: 'enterprise', range: { min: 500 } },
  { pattern: /\b(500\+|1000\+|over\s*(500|1000)|more\s*than\s*(500|1000))\s*(employees?|people|staff)?\b/i, size: 'enterprise', range: { min: 500 } },
];

// ============= Budget/Price Patterns =============

const BUDGET_PATTERNS: Array<{ pattern: RegExp; level: EnhancedParsedQuery['budgetLevel']; signals: string[] }> = [
  // Budget/Affordable
  { 
    pattern: /\b(affordable|cheap|budget|low[- ]cost|economical|value|inexpensive|discount)\b/i,
    level: 'budget',
    signals: ['affordable', 'budget-friendly', 'cost-effective']
  },
  
  // Mid-range
  { 
    pattern: /\b(mid[- ]?range|moderate|reasonable|fair[- ]?price|competitive[- ]?price)\b/i,
    level: 'mid-range',
    signals: ['mid-range', 'reasonably priced']
  },
  
  // Premium
  { 
    pattern: /\b(premium|luxury|high[- ]end|exclusive|boutique|upscale|top[- ]tier)\b/i,
    level: 'premium',
    signals: ['premium', 'high-end', 'luxury']
  },
  
  // Enterprise pricing
  { 
    pattern: /\b(enterprise[- ]grade|enterprise[- ]level|custom[- ]pricing|contract)\b/i,
    level: 'enterprise',
    signals: ['enterprise', 'custom pricing', 'contract-based']
  },
];

// ============= Location Patterns =============

const US_STATES: Record<string, string> = {
  'alabama': 'AL', 'alaska': 'AK', 'arizona': 'AZ', 'arkansas': 'AR',
  'california': 'CA', 'colorado': 'CO', 'connecticut': 'CT', 'delaware': 'DE',
  'florida': 'FL', 'georgia': 'GA', 'hawaii': 'HI', 'idaho': 'ID',
  'illinois': 'IL', 'indiana': 'IN', 'iowa': 'IA', 'kansas': 'KS',
  'kentucky': 'KY', 'louisiana': 'LA', 'maine': 'ME', 'maryland': 'MD',
  'massachusetts': 'MA', 'michigan': 'MI', 'minnesota': 'MN', 'mississippi': 'MS',
  'missouri': 'MO', 'montana': 'MT', 'nebraska': 'NE', 'nevada': 'NV',
  'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
  'north carolina': 'NC', 'north dakota': 'ND', 'ohio': 'OH', 'oklahoma': 'OK',
  'oregon': 'OR', 'pennsylvania': 'PA', 'rhode island': 'RI', 'south carolina': 'SC',
  'south dakota': 'SD', 'tennessee': 'TN', 'texas': 'TX', 'utah': 'UT',
  'vermont': 'VT', 'virginia': 'VA', 'washington': 'WA', 'west virginia': 'WV',
  'wisconsin': 'WI', 'wyoming': 'WY', 'district of columbia': 'DC',
};

const STATE_ABBREVS = Object.fromEntries(
  Object.entries(US_STATES).map(([name, abbr]) => [abbr.toLowerCase(), abbr])
);

// City aliases and abbreviations
const CITY_ALIASES: Record<string, { city: string; state: string }> = {
  'sf': { city: 'San Francisco', state: 'CA' },
  'la': { city: 'Los Angeles', state: 'CA' },
  'nyc': { city: 'New York', state: 'NY' },
  'dc': { city: 'Washington', state: 'DC' },
  'atl': { city: 'Atlanta', state: 'GA' },
  'chi': { city: 'Chicago', state: 'IL' },
  'phx': { city: 'Phoenix', state: 'AZ' },
  'philly': { city: 'Philadelphia', state: 'PA' },
  'dallas': { city: 'Dallas', state: 'TX' },
  'houston': { city: 'Houston', state: 'TX' },
  'austin': { city: 'Austin', state: 'TX' },
  'sea': { city: 'Seattle', state: 'WA' },
  'den': { city: 'Denver', state: 'CO' },
  'bos': { city: 'Boston', state: 'MA' },
  'mia': { city: 'Miami', state: 'FL' },
  'sj': { city: 'San Jose', state: 'CA' },
  'sd': { city: 'San Diego', state: 'CA' },
  'pdx': { city: 'Portland', state: 'OR' },
  'vegas': { city: 'Las Vegas', state: 'NV' },
  'lv': { city: 'Las Vegas', state: 'NV' },
  'bay area': { city: 'San Francisco Bay Area', state: 'CA' },
  'silicon valley': { city: 'Silicon Valley', state: 'CA' },
  'socal': { city: 'Southern California', state: 'CA' },
  'norcal': { city: 'Northern California', state: 'CA' },
};

// ============= Multi-Location Parser =============

function parseMultipleLocations(query: string): EnhancedParsedQuery['locations'] {
  const normalized = query.toLowerCase();
  const locations: EnhancedParsedQuery['locations'] = [];
  
  // Pattern: "in X and Y" or "in X, Y, and Z"
  const multiLocationMatch = normalized.match(/\bin\s+(.+?)(?:\s*$|(?=\s+(?:for|with|that|who)))/i);
  
  if (multiLocationMatch) {
    const locationPart = multiLocationMatch[1];
    
    // Split by "and", ",", "or"
    const parts = locationPart.split(/\s*(?:,\s*(?:and\s+)?|(?:\s+and\s+)|\s+or\s+)\s*/);
    
    for (const part of parts) {
      const location = parseSingleLocation(part.trim());
      if (location.city || location.state) {
        locations.push(location);
      }
    }
  }
  
  // Fallback: single location
  if (locations.length === 0) {
    const singleLocation = parseSingleLocation(normalized);
    if (singleLocation.city || singleLocation.state) {
      locations.push(singleLocation);
    }
  }
  
  // Default to nationwide if no location found
  if (locations.length === 0) {
    locations.push({ country: 'US' });
  }
  
  return locations;
}

function parseSingleLocation(text: string): EnhancedParsedQuery['locations'][0] {
  const normalized = text.toLowerCase().trim();
  
  // Check city aliases first
  for (const [alias, info] of Object.entries(CITY_ALIASES)) {
    if (normalized === alias || normalized.includes(alias)) {
      return {
        city: info.city,
        state: info.state,
        country: 'US',
      };
    }
  }
  
  // Pattern: "City, ST" or "City ST"
  const cityStateMatch = normalized.match(/^([a-z][a-z\s]+?)[\s,]+([a-z]{2})$/i);
  if (cityStateMatch) {
    const cityPart = cityStateMatch[1].trim();
    const statePart = cityStateMatch[2].trim().toUpperCase();
    
    if (STATE_ABBREVS[statePart.toLowerCase()] || Object.values(US_STATES).includes(statePart)) {
      return {
        city: toTitleCase(cityPart),
        state: statePart,
        country: 'US',
      };
    }
  }
  
  // Check for state name
  for (const [stateName, abbr] of Object.entries(US_STATES)) {
    if (normalized === stateName || normalized.includes(stateName)) {
      return {
        state: abbr,
        country: 'US',
      };
    }
  }
  
  // Check for state abbreviation
  for (const [abbr, stateCode] of Object.entries(STATE_ABBREVS)) {
    if (normalized === abbr) {
      return {
        state: stateCode,
        country: 'US',
      };
    }
  }
  
  // Assume it's a city name
  if (normalized.length > 2) {
    return {
      city: toTitleCase(normalized),
      country: 'US',
    };
  }
  
  return { country: 'US' };
}

// ============= Industry Parser =============

function parseIndustry(query: string): {
  industry: string;
  businessType: string;
  aliases: string[];
  related: string[];
} {
  const normalized = query.toLowerCase();
  
  // Remove location and modifier words for cleaner matching
  const cleanedQuery = normalized
    .replace(/\bin\s+[^,]+(?:,\s*[a-z]{2})?\s*/gi, '')
    .replace(/\b(find|search|looking for|need|want|get)\b/gi, '')
    .replace(/\b(best|top|good|great|local|nearby|affordable|premium)\b/gi, '')
    .trim();
  
  // Check for matches in synonym map
  let canonical: string | undefined;
  let matchedTerm: string | undefined;
  
  // Check multi-word phrases first
  for (const [term, canonicalIndustry] of SYNONYM_TO_CANONICAL.entries()) {
    if (term.includes(' ') && cleanedQuery.includes(term)) {
      canonical = canonicalIndustry;
      matchedTerm = term;
      break;
    }
  }
  
  // Then check single words
  if (!canonical) {
    const words = cleanedQuery.split(/\s+/);
    for (const word of words) {
      if (SYNONYM_TO_CANONICAL.has(word)) {
        canonical = SYNONYM_TO_CANONICAL.get(word)!;
        matchedTerm = word;
        break;
      }
    }
  }
  
  if (!canonical) {
    // Fallback: use the first significant word
    const fallbackMatch = cleanedQuery.match(/^([a-z]+(?:\s+[a-z]+)?)/);
    canonical = fallbackMatch ? fallbackMatch[1] : 'business';
    matchedTerm = canonical;
  }
  
  // Get all aliases for the canonical industry
  const aliases = INDUSTRY_SYNONYMS[canonical] || [];
  
  // Find related industries (industries that share some synonyms or are in same category)
  const related: string[] = [];
  for (const [industry, synonyms] of Object.entries(INDUSTRY_SYNONYMS)) {
    if (industry === canonical) continue;
    
    // Check if any synonym overlaps
    const hasOverlap = synonyms.some(s => 
      aliases.includes(s) || 
      s.includes(canonical) || 
      canonical.includes(industry)
    );
    
    if (hasOverlap) {
      related.push(industry);
    }
  }
  
  return {
    industry: canonical,
    businessType: matchedTerm || canonical,
    aliases,
    related: related.slice(0, 5), // Limit to top 5 related
  };
}

// ============= Company Size Parser =============

function parseCompanySize(query: string): {
  size?: EnhancedParsedQuery['companySize'];
  range?: { min?: number; max?: number };
} {
  const normalized = query.toLowerCase();
  
  for (const { pattern, size, range } of SIZE_PATTERNS) {
    if (pattern.test(normalized)) {
      return { size, range };
    }
  }
  
  return {};
}

// ============= Budget Parser =============

function parseBudget(query: string): {
  level?: EnhancedParsedQuery['budgetLevel'];
  signals: string[];
} {
  const normalized = query.toLowerCase();
  const signals: string[] = [];
  let level: EnhancedParsedQuery['budgetLevel'] | undefined;
  
  for (const { pattern, level: budgetLevel, signals: budgetSignals } of BUDGET_PATTERNS) {
    if (pattern.test(normalized)) {
      level = budgetLevel;
      signals.push(...budgetSignals);
      break;
    }
  }
  
  return { level, signals };
}

// ============= Intent Detection =============

type QueryIntent = 'local_service' | 'b2b' | 'professional' | 'restaurant' | 'retail' | 'general';

function detectIntent(query: string, industry: string): QueryIntent {
  const normalized = query.toLowerCase();
  
  // B2B indicators
  if (/\b(b2b|wholesale|supplier|vendor|partner|enterprise|saas|software)\b/i.test(normalized)) {
    return 'b2b';
  }
  
  // Professional services
  if (/\b(consultant|consulting|advisor|agency|firm|practice)\b/i.test(normalized)) {
    return 'professional';
  }
  
  // Restaurant
  if (/\b(restaurant|cafe|bar|food|diner|eatery|bistro|catering)\b/i.test(normalized)) {
    return 'restaurant';
  }
  
  // Retail
  if (/\b(store|shop|retail|boutique|outlet|dealer)\b/i.test(normalized)) {
    return 'retail';
  }
  
  // Industry-based detection
  const b2bIndustries = ['software', 'technology', 'manufacturing', 'wholesale', 'consulting'];
  if (b2bIndustries.includes(industry)) {
    return 'b2b';
  }
  
  return 'local_service';
}

// ============= Modifiers Parser =============

const MODIFIERS = new Set([
  'best', 'top', 'good', 'great', 'local', 'nearby', 'near', 'around',
  'licensed', 'certified', 'professional', 'affordable', 'cheap', 'quality',
  'reliable', 'trusted', 'recommended', 'rated', 'reviewed', 'emergency',
  '24/7', '24 hour', 'residential', 'commercial', 'find', 'looking', 'need',
  'search', 'get', 'hire', 'reputable', 'experienced', 'expert',
]);

function extractModifiers(query: string): string[] {
  const words = query.toLowerCase().split(/\s+/);
  return words.filter(w => MODIFIERS.has(w));
}

// ============= Utility Functions =============

function toTitleCase(str: string): string {
  return str.replace(/\b\w/g, c => c.toUpperCase());
}

function calculateConfidence(query: EnhancedParsedQuery): number {
  let confidence = 0.5; // Base confidence
  
  // Boost for matched industry
  if (query.industryAliases.length > 0) {
    confidence += 0.2;
  }
  
  // Boost for clear location
  if (query.locations.some(l => l.city && l.state)) {
    confidence += 0.15;
  } else if (query.locations.some(l => l.city || l.state)) {
    confidence += 0.1;
  }
  
  // Boost for company size
  if (query.companySize) {
    confidence += 0.05;
  }
  
  // Boost for budget signals
  if (query.budgetLevel) {
    confidence += 0.05;
  }
  
  // Cap at 1.0
  return Math.min(1.0, confidence);
}

// ============= Main Parser =============

/**
 * Parse a natural language query with enhanced NLP
 */
export function parseQueryEnhanced(rawQuery: string): EnhancedParsedQuery {
  // Check cache first
  const cacheKeyStr = cacheKey({ rawQuery, enhanced: true });
  const cached = queryCache.get(cacheKeyStr) as EnhancedParsedQuery | undefined;
  if (cached) {
    logger.debug('Enhanced query cache hit', { query: rawQuery });
    return cached;
  }
  
  // Parse components
  const locations = parseMultipleLocations(rawQuery);
  const { industry, businessType, aliases, related } = parseIndustry(rawQuery);
  const { size: companySize, range: employeeRange } = parseCompanySize(rawQuery);
  const { level: budgetLevel, signals: priceSignals } = parseBudget(rawQuery);
  const modifiers = extractModifiers(rawQuery);
  const intent = detectIntent(rawQuery, industry);
  
  const parsed: EnhancedParsedQuery = {
    // Standard fields
    industry,
    businessType,
    location: locations[0] || { country: 'US' },
    modifiers,
    intent,
    rawQuery,
    
    // Enhanced fields
    locations,
    companySize,
    employeeRange,
    budgetLevel,
    priceSignals,
    industryAliases: aliases,
    relatedIndustries: related,
    parseConfidence: 0, // Will be calculated
  };
  
  parsed.parseConfidence = calculateConfidence(parsed);
  
  // Cache the result
  queryCache.set(cacheKeyStr, parsed, 1800000); // 30 minutes
  
  logger.info('Enhanced query parsed', {
    raw: rawQuery,
    industry,
    businessType,
    locations: locations.length,
    companySize,
    budgetLevel,
    confidence: parsed.parseConfidence.toFixed(2),
  });
  
  return parsed;
}

/**
 * Build expanded search queries for multi-location and synonym support
 */
export function buildExpandedSearchQueries(parsed: EnhancedParsedQuery): string[] {
  const queries: string[] = [];
  
  // For each location
  for (const location of parsed.locations) {
    const locationStr = [location.city, location.state].filter(Boolean).join(', ') || 'USA';
    
    // Primary business type query
    queries.push(`${parsed.businessType} ${locationStr}`);
    
    // Industry query
    if (parsed.industry !== parsed.businessType) {
      queries.push(`${parsed.industry} companies ${locationStr}`);
    }
    
    // Top aliases
    for (const alias of parsed.industryAliases.slice(0, 2)) {
      queries.push(`${alias} ${locationStr}`);
    }
    
    // Add company size modifier if present
    if (parsed.companySize) {
      queries.push(`${parsed.companySize} ${parsed.businessType} ${locationStr}`);
    }
    
    // Directory-specific queries
    queries.push(`${parsed.businessType} directory ${location.state || locationStr}`);
  }
  
  // Deduplicate
  return [...new Set(queries)];
}

export default {
  parseQueryEnhanced,
  buildExpandedSearchQueries,
};
