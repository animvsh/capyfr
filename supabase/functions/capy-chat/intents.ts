/**
 * Intent Classification - Parse and classify user queries
 */

import type { QueryIntent, ParsedQuery } from './types.ts';

// ============= Intent Patterns =============

const INTENT_PATTERNS: Record<QueryIntent, RegExp[]> = {
  discover_businesses: [
    /^find\s+(?:\w+\s+)*(?:restaurants?|businesses?|companies?|stores?|shops?)\s+/i,
    /^(?:search|look)\s+for\s+(?:\w+\s+)*(?:restaurants?|businesses?|companies?)\s+/i,
    /^(?:get|show)\s+(?:me\s+)?(?:\w+\s+)*(?:restaurants?|businesses?|stores?)\s+/i,
    /(?:restaurants?|businesses?|stores?|shops?)\s+(?:in|near|around)\s+/i,
    /^list\s+(?:\w+\s+)*(?:restaurants?|businesses?)\s+/i,
  ],
  discover_people: [
    /^find\s+(?:\w+\s+)*(?:people|professionals?|experts?|contacts?)\s+/i,
    /^(?:search|look)\s+for\s+(?:\w+\s+)*(?:people|professionals?)\s+/i,
    /^(?:get|show)\s+(?:me\s+)?(?:\w+\s+)*contacts?\s+/i,
  ],
  find_owners: [
    /(?:owner|owners)\s+(?:of|in|at|for)/i,
    /^find\s+(?:\w+\s+)*owners?\s+/i,
    /(?:business|restaurant|company)\s+owners?\s+/i,
    /who\s+owns?\s+/i,
    /^find\s+(?:the\s+)?owner/i,
  ],
  find_by_role: [
    /^find\s+(?:\w+\s+)*(?:ceos?|ctos?|cfos?|coos?|founders?|directors?|managers?|vps?|head\s+of)/i,
    /(?:ceos?|ctos?|cfos?|founders?|directors?)\s+(?:at|of|in|from)\s+/i,
    /^(?:search|look)\s+for\s+(?:\w+\s+)*(?:ceos?|ctos?|founders?)/i,
    /decision\s*makers?\s+/i,
    /^find\s+(?:\w+\s+)*(?:engineers?|developers?|designers?)/i,
    /\b(?:ceo|cto|cfo|coo|founder|owner)s?\b/i,
  ],
  enrich_leads: [
    /^enrich\s+/i,
    /^get\s+(?:more\s+)?(?:info|information|details)\s+(?:on|about|for)\s+/i,
    /^(?:lookup|look\s+up)\s+/i,
    /^find\s+(?:contact|email|phone)\s+(?:for|of)\s+/i,
  ],
  general_search: [
    /^find\s+/i,
    /^search\s+/i,
    /^(?:get|show)\s+/i,
    /.*/,  // Catch-all
  ],
};

// ============= Entity Extraction Patterns =============

const BUSINESS_TYPES = [
  'restaurant', 'restaurants', 'cafe', 'cafes', 'coffee shop', 'coffee shops',
  'bar', 'bars', 'pub', 'pubs', 'brewery', 'breweries',
  'store', 'stores', 'shop', 'shops', 'boutique', 'boutiques',
  'salon', 'salons', 'spa', 'spas', 'barbershop', 'barbershops',
  'gym', 'gyms', 'fitness center', 'fitness centers',
  'dentist', 'dentists', 'dental', 'dental office', 'dental offices',
  'doctor', 'doctors', 'physician', 'physicians', 'clinic', 'clinics',
  'lawyer', 'lawyers', 'attorney', 'attorneys', 'law firm', 'law firms',
  'accountant', 'accountants', 'accounting firm', 'accounting firms',
  'contractor', 'contractors', 'plumber', 'plumbers', 'electrician', 'electricians',
  'landscaper', 'landscapers', 'landscaping', 'roofer', 'roofers',
  'auto shop', 'auto shops', 'mechanic', 'mechanics', 'auto repair',
  'hotel', 'hotels', 'motel', 'motels', 'bed and breakfast', 'b&b',
  'startup', 'startups', 'company', 'companies', 'business', 'businesses',
  'agency', 'agencies', 'studio', 'studios', 'firm', 'firms',
];

const ROLES = [
  'ceo', 'cto', 'cfo', 'coo', 'cmo', 'cio',
  'founder', 'co-founder', 'cofounder',
  'owner', 'partner', 'principal',
  'president', 'vp', 'vice president',
  'director', 'manager', 'lead', 'head',
  'engineer', 'developer', 'designer', 'architect',
  'marketer', 'sales', 'account executive',
];

const INDUSTRIES = [
  'tech', 'technology', 'software', 'saas', 'ai', 'artificial intelligence',
  'fintech', 'healthcare', 'health tech', 'edtech', 'education',
  'ecommerce', 'e-commerce', 'retail', 'consumer',
  'real estate', 'construction', 'manufacturing',
  'media', 'entertainment', 'gaming',
  'food', 'hospitality', 'travel',
  'finance', 'banking', 'insurance',
  'legal', 'professional services', 'consulting',
];

const MODIFIERS = [
  'best', 'top', 'leading', 'popular', 'local', 'nearby',
  'affordable', 'cheap', 'premium', 'luxury',
  'new', 'established', 'growing', 'successful',
  'small', 'large', 'medium-sized',
  'indie', 'independent', 'chain', 'franchise',
];

// US States for location detection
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
  'wisconsin': 'WI', 'wyoming': 'WY',
};

// ============= Main Parser =============

/**
 * Parse a user query into structured components
 */
export function parseQuery(query: string): ParsedQuery {
  const lower = query.toLowerCase();
  
  // Detect intent
  let intent: QueryIntent = 'general_search';
  for (const [intentType, patterns] of Object.entries(INTENT_PATTERNS)) {
    for (const pattern of patterns) {
      if (pattern.test(lower)) {
        intent = intentType as QueryIntent;
        break;
      }
    }
    if (intent !== 'general_search') break;
  }
  
  // Extract business type
  let businessType: string | undefined;
  for (const type of BUSINESS_TYPES) {
    if (lower.includes(type)) {
      businessType = type;
      break;
    }
  }
  
  // Extract role
  let role: string | undefined;
  for (const r of ROLES) {
    if (lower.includes(r)) {
      role = r;
      break;
    }
  }
  
  // Extract industry
  let industry: string | undefined;
  for (const ind of INDUSTRIES) {
    if (lower.includes(ind)) {
      industry = ind;
      break;
    }
  }
  
  // Extract location
  const location = extractLocation(query);
  
  // Extract modifiers
  const modifiers: string[] = [];
  for (const mod of MODIFIERS) {
    if (lower.includes(mod)) {
      modifiers.push(mod);
    }
  }
  
  // Detect target audience (for "who need X" queries)
  let targetAudience: string | undefined;
  const needMatch = query.match(/who\s+(?:need|want|are looking for)\s+(.+)/i);
  if (needMatch) {
    targetAudience = needMatch[1].trim();
  }

  return {
    intent,
    businessType,
    role,
    location: location || { country: 'US' },
    industry,
    modifiers,
    targetAudience,
    rawQuery: query,
  };
}

/**
 * Extract location from query
 */
function extractLocation(query: string): ParsedQuery['location'] | null {
  // Pattern: "in/near/around [City], [State]" or "[City], [State]"
  const locationPatterns = [
    /(?:in|near|around|from)\s+([A-Za-z\s]+),\s*([A-Z]{2})\b/i,
    /(?:in|near|around|from)\s+([A-Za-z\s]+)\s+([A-Z]{2})\b/i,
    /([A-Za-z\s]+),\s*([A-Z]{2})\s*(?:area|region)?/i,
  ];
  
  for (const pattern of locationPatterns) {
    const match = query.match(pattern);
    if (match) {
      return {
        city: match[1].trim(),
        state: match[2].toUpperCase(),
        country: 'US',
      };
    }
  }
  
  // Check for state name only
  const lower = query.toLowerCase();
  for (const [name, code] of Object.entries(US_STATES)) {
    if (lower.includes(name)) {
      return {
        state: code,
        country: 'US',
      };
    }
  }
  
  // Check for state code only (standalone)
  const stateCodeMatch = query.match(/\b([A-Z]{2})\b/);
  if (stateCodeMatch) {
    const code = stateCodeMatch[1];
    if (Object.values(US_STATES).includes(code)) {
      return {
        state: code,
        country: 'US',
      };
    }
  }
  
  // Common cities without state codes
  const cities: Record<string, { city: string; state: string; country: string }> = {
    'san francisco': { city: 'San Francisco', state: 'CA', country: 'US' },
    'los angeles': { city: 'Los Angeles', state: 'CA', country: 'US' },
    'new york': { city: 'New York', state: 'NY', country: 'US' },
    'nyc': { city: 'New York', state: 'NY', country: 'US' },
    'chicago': { city: 'Chicago', state: 'IL', country: 'US' },
    'austin': { city: 'Austin', state: 'TX', country: 'US' },
    'seattle': { city: 'Seattle', state: 'WA', country: 'US' },
    'miami': { city: 'Miami', state: 'FL', country: 'US' },
    'boston': { city: 'Boston', state: 'MA', country: 'US' },
    'denver': { city: 'Denver', state: 'CO', country: 'US' },
    'atlanta': { city: 'Atlanta', state: 'GA', country: 'US' },
    'portland': { city: 'Portland', state: 'OR', country: 'US' },
    'san diego': { city: 'San Diego', state: 'CA', country: 'US' },
    'phoenix': { city: 'Phoenix', state: 'AZ', country: 'US' },
    'dallas': { city: 'Dallas', state: 'TX', country: 'US' },
    'houston': { city: 'Houston', state: 'TX', country: 'US' },
    'santa cruz': { city: 'Santa Cruz', state: 'CA', country: 'US' },
  };
  
  for (const [name, loc] of Object.entries(cities)) {
    if (lower.includes(name)) {
      return loc;
    }
  }

  // Common regions
  const regions: Record<string, { region: string; country: string }> = {
    'bay area': { region: 'San Francisco Bay Area', country: 'US' },
    'silicon valley': { region: 'Silicon Valley', country: 'US' },
    'new england': { region: 'New England', country: 'US' },
    'midwest': { region: 'Midwest', country: 'US' },
    'pacific northwest': { region: 'Pacific Northwest', country: 'US' },
    'socal': { region: 'Southern California', country: 'US' },
    'southern california': { region: 'Southern California', country: 'US' },
    'norcal': { region: 'Northern California', country: 'US' },
    'northern california': { region: 'Northern California', country: 'US' },
  };
  
  for (const [name, loc] of Object.entries(regions)) {
    if (lower.includes(name)) {
      return loc;
    }
  }
  
  return null;
}

/**
 * Get human-readable intent description
 */
export function getIntentDescription(intent: QueryIntent): string {
  const descriptions: Record<QueryIntent, string> = {
    discover_businesses: 'Finding businesses',
    discover_people: 'Finding people',
    find_owners: 'Finding business owners',
    find_by_role: 'Finding people by role',
    enrich_leads: 'Enriching lead data',
    general_search: 'General search',
  };
  return descriptions[intent];
}

export default parseQuery;
