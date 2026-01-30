/**
 * Query Parser - Extract structured data from natural language queries
 */

import type { ParsedQuery } from '../types/index.ts';
import { createLogger, queryCache, cacheKey } from '../utils/index.ts';

const logger = createLogger('query-parser');

// Common industry keywords and their canonical forms
const INDUSTRY_MAP: Record<string, { industry: string; businessType: string }> = {
  // Home Services
  'plumber': { industry: 'plumbing', businessType: 'plumber' },
  'plumbers': { industry: 'plumbing', businessType: 'plumber' },
  'plumbing': { industry: 'plumbing', businessType: 'plumber' },
  'electrician': { industry: 'electrical', businessType: 'electrician' },
  'electricians': { industry: 'electrical', businessType: 'electrician' },
  'electrical': { industry: 'electrical', businessType: 'electrician' },
  'hvac': { industry: 'hvac', businessType: 'hvac contractor' },
  'heating': { industry: 'hvac', businessType: 'hvac contractor' },
  'air conditioning': { industry: 'hvac', businessType: 'hvac contractor' },
  'roofer': { industry: 'roofing', businessType: 'roofer' },
  'roofers': { industry: 'roofing', businessType: 'roofer' },
  'roofing': { industry: 'roofing', businessType: 'roofer' },
  'landscaper': { industry: 'landscaping', businessType: 'landscaper' },
  'landscaping': { industry: 'landscaping', businessType: 'landscaper' },
  'lawn care': { industry: 'landscaping', businessType: 'lawn care' },
  'painter': { industry: 'painting', businessType: 'painter' },
  'painting': { industry: 'painting', businessType: 'painter' },
  'contractor': { industry: 'construction', businessType: 'general contractor' },
  'contractors': { industry: 'construction', businessType: 'general contractor' },
  'handyman': { industry: 'handyman', businessType: 'handyman' },
  'cleaner': { industry: 'cleaning', businessType: 'cleaning service' },
  'cleaning': { industry: 'cleaning', businessType: 'cleaning service' },
  'maid': { industry: 'cleaning', businessType: 'maid service' },
  'pest control': { industry: 'pest control', businessType: 'pest control' },
  'exterminator': { industry: 'pest control', businessType: 'exterminator' },
  
  // Professional Services
  'lawyer': { industry: 'legal', businessType: 'lawyer' },
  'attorney': { industry: 'legal', businessType: 'attorney' },
  'accountant': { industry: 'accounting', businessType: 'accountant' },
  'cpa': { industry: 'accounting', businessType: 'cpa' },
  'dentist': { industry: 'dental', businessType: 'dentist' },
  'doctor': { industry: 'medical', businessType: 'doctor' },
  'physician': { industry: 'medical', businessType: 'physician' },
  'therapist': { industry: 'mental health', businessType: 'therapist' },
  'chiropractor': { industry: 'chiropractic', businessType: 'chiropractor' },
  'veterinarian': { industry: 'veterinary', businessType: 'veterinarian' },
  'vet': { industry: 'veterinary', businessType: 'veterinarian' },
  'realtor': { industry: 'real estate', businessType: 'realtor' },
  'real estate': { industry: 'real estate', businessType: 'real estate agent' },
  
  // Food & Hospitality
  'restaurant': { industry: 'restaurant', businessType: 'restaurant' },
  'restaurants': { industry: 'restaurant', businessType: 'restaurant' },
  'cafe': { industry: 'restaurant', businessType: 'cafe' },
  'coffee shop': { industry: 'restaurant', businessType: 'coffee shop' },
  'bar': { industry: 'restaurant', businessType: 'bar' },
  'bakery': { industry: 'restaurant', businessType: 'bakery' },
  'catering': { industry: 'catering', businessType: 'caterer' },
  'caterer': { industry: 'catering', businessType: 'caterer' },
  
  // Automotive
  'mechanic': { industry: 'automotive', businessType: 'auto mechanic' },
  'auto repair': { industry: 'automotive', businessType: 'auto repair' },
  'car wash': { industry: 'automotive', businessType: 'car wash' },
  'auto body': { industry: 'automotive', businessType: 'auto body shop' },
  'towing': { industry: 'automotive', businessType: 'towing service' },
  
  // Retail
  'florist': { industry: 'florist', businessType: 'florist' },
  'flower shop': { industry: 'florist', businessType: 'florist' },
  'jeweler': { industry: 'jewelry', businessType: 'jeweler' },
  'jewelry': { industry: 'jewelry', businessType: 'jewelry store' },
  'pet store': { industry: 'pet', businessType: 'pet store' },
  'gym': { industry: 'fitness', businessType: 'gym' },
  'fitness': { industry: 'fitness', businessType: 'fitness center' },
  
  // B2B
  'manufacturer': { industry: 'manufacturing', businessType: 'manufacturer' },
  'supplier': { industry: 'wholesale', businessType: 'supplier' },
  'wholesaler': { industry: 'wholesale', businessType: 'wholesaler' },
  'distributor': { industry: 'distribution', businessType: 'distributor' },
};

// State abbreviations and full names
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

// Reverse lookup for abbreviations
const STATE_ABBREVS = Object.fromEntries(
  Object.entries(US_STATES).map(([name, abbr]) => [abbr.toLowerCase(), abbr])
);

// Major cities mapped to their default state (for inference when state not provided)
const CITY_TO_STATE: Record<string, string> = {
  // Most populous US cities
  'new york': 'NY', 'nyc': 'NY', 'manhattan': 'NY', 'brooklyn': 'NY',
  'los angeles': 'CA', 'la': 'CA',
  'chicago': 'IL',
  'houston': 'TX',
  'phoenix': 'AZ',
  'philadelphia': 'PA', 'philly': 'PA',
  'san antonio': 'TX',
  'san diego': 'CA',
  'dallas': 'TX',
  'san jose': 'CA',
  'austin': 'TX',
  'jacksonville': 'FL',
  'fort worth': 'TX',
  'columbus': 'OH',
  'charlotte': 'NC',
  'san francisco': 'CA', 'sf': 'CA',
  'indianapolis': 'IN',
  'seattle': 'WA',
  'denver': 'CO',
  'washington': 'DC', 'dc': 'DC',
  'boston': 'MA',
  'el paso': 'TX',
  'nashville': 'TN',
  'detroit': 'MI',
  'oklahoma city': 'OK',
  'portland': 'OR', // Default to Oregon (larger city)
  'las vegas': 'NV', 'vegas': 'NV',
  'memphis': 'TN',
  'louisville': 'KY',
  'baltimore': 'MD',
  'milwaukee': 'WI',
  'albuquerque': 'NM',
  'tucson': 'AZ',
  'fresno': 'CA',
  'sacramento': 'CA',
  'mesa': 'AZ',
  'kansas city': 'MO', // Default to Missouri (larger city)
  'atlanta': 'GA',
  'miami': 'FL',
  'raleigh': 'NC',
  'omaha': 'NE',
  'long beach': 'CA',
  'virginia beach': 'VA',
  'oakland': 'CA',
  'minneapolis': 'MN',
  'tampa': 'FL',
  'tulsa': 'OK',
  'arlington': 'TX', // Default to Texas (larger city)
  'new orleans': 'LA',
  'cleveland': 'OH',
  'honolulu': 'HI',
  'anaheim': 'CA',
  'henderson': 'NV',
  'orlando': 'FL',
  'lexington': 'KY',
  'irvine': 'CA',
  'stockton': 'CA',
  'riverside': 'CA',
  'corpus christi': 'TX',
  'newark': 'NJ',
  'st. louis': 'MO', 'st louis': 'MO', 'saint louis': 'MO',
  'pittsburgh': 'PA',
  'cincinnati': 'OH',
  'anchorage': 'AK',
  'greensboro': 'NC',
  'santa cruz': 'CA',
  'santa barbara': 'CA',
  'santa monica': 'CA',
  'palo alto': 'CA',
  'beverly hills': 'CA',
  'pasadena': 'CA',
  'scottsdale': 'AZ',
  'plano': 'TX',
  'boise': 'ID',
  'salt lake city': 'UT', 'slc': 'UT',
  'madison': 'WI',
  'providence': 'RI',
  'hartford': 'CT',
  'buffalo': 'NY',
  'rochester': 'NY',
  'albany': 'NY',
  'des moines': 'IA',
  'birmingham': 'AL',
  'richmond': 'VA',
  'charleston': 'SC', // Default to SC (more common)
  'savannah': 'GA',
  'knoxville': 'TN',
  'chattanooga': 'TN',
  'little rock': 'AR',
  'spokane': 'WA',
  'tacoma': 'WA',
  'baton rouge': 'LA',
  'mobile': 'AL',
  'montgomery': 'AL',
  'jackson': 'MS',
  'wichita': 'KS',
  'topeka': 'KS',
  'fargo': 'ND',
  'sioux falls': 'SD',
  'billings': 'MT',
  'cheyenne': 'WY',
  'burlington': 'VT',
  'concord': 'NH',
  'dover': 'DE',
  'wilmington': 'DE',
};

// Major cities set for quick lookup
const MAJOR_CITIES = new Set(Object.keys(CITY_TO_STATE));

// Modifier words that don't contribute to business type
const MODIFIERS = new Set([
  'best', 'top', 'good', 'great', 'local', 'nearby', 'near', 'around',
  'licensed', 'certified', 'professional', 'affordable', 'cheap', 'quality',
  'reliable', 'trusted', 'recommended', 'rated', 'reviewed', 'emergency',
  '24/7', '24 hour', 'residential', 'commercial', 'find', 'looking', 'need',
  'search', 'get', 'hire',
]);

// Intent detection patterns
const INTENT_PATTERNS: Array<{ pattern: RegExp; intent: ParsedQuery['intent'] }> = [
  { pattern: /restaurant|cafe|bar|food|diner|eatery|bistro/i, intent: 'restaurant' },
  { pattern: /b2b|wholesale|supplier|manufacturer|distributor/i, intent: 'b2b' },
  { pattern: /lawyer|attorney|accountant|cpa|doctor|dentist|therapist|physician/i, intent: 'professional' },
  { pattern: /store|shop|retail|boutique/i, intent: 'retail' },
];

/**
 * Extract location from query
 */
function extractLocation(query: string): ParsedQuery['location'] {
  const normalized = query.toLowerCase();
  const words = normalized.split(/[\s,]+/);
  
  let city: string | undefined;
  let state: string | undefined;
  
  // Check for "in [location]" pattern with state abbreviation
  // First try: "in City, ST" or "in City ST"
  const inMatchWithState = normalized.match(/\bin\s+([a-z][a-z\s]+?)[\s,]+([a-z]{2})\s*$/i);
  if (inMatchWithState) {
    const locationPart = inMatchWithState[1].trim();
    const statePart = inMatchWithState[2].trim().toUpperCase();
    
    // Check if state part is a valid state abbreviation
    if (STATE_ABBREVS[statePart.toLowerCase()] || Object.values(US_STATES).includes(statePart)) {
      city = locationPart;
      state = STATE_ABBREVS[statePart.toLowerCase()] || statePart;
    }
  }
  
  // Try: "in City, [Full State Name]" (e.g., "in Miami, Florida")
  if (!city || !state) {
    const inMatchWithFullState = normalized.match(/\bin\s+([a-z][a-z\s]+?)[\s,]+([a-z\s]+?)\s*$/i);
    if (inMatchWithFullState) {
      const locationPart = inMatchWithFullState[1].trim();
      const statePart = inMatchWithFullState[2].trim().toLowerCase();
      
      // Check if it's a full state name
      if (US_STATES[statePart]) {
        city = locationPart;
        state = US_STATES[statePart];
      }
    }
  }
  
  // Second try: "in City" without state - and try to infer state from city
  if (!city) {
    const inMatchNoState = normalized.match(/\bin\s+([a-z][a-z\s]+?)\s*$/i);
    if (inMatchNoState) {
      const locationPart = inMatchNoState[1].trim();
      // Make sure we don't capture just a state abbreviation
      if (locationPart.length > 2 && !STATE_ABBREVS[locationPart.toLowerCase()]) {
        city = locationPart;
        // Try to infer state from known city
        if (!state && CITY_TO_STATE[locationPart.toLowerCase()]) {
          state = CITY_TO_STATE[locationPart.toLowerCase()];
        }
      }
    }
  }
  
  // Fallback: look for state abbreviations anywhere (excluding common words)
  // Skip "in" as it's a common word, not Indiana in most contexts
  if (!state) {
    for (const word of words) {
      const upper = word.toUpperCase();
      // Skip "IN" (Indiana) and "ME" (Maine) and "OR" (Oregon) as they're common words
      if (upper === 'IN' || upper === 'ME' || upper === 'OR') continue;
      if (STATE_ABBREVS[word] || Object.values(US_STATES).includes(upper)) {
        state = upper;
        break;
      }
    }
  }
  
  // Fallback: look for state names
  if (!state) {
    for (const [stateName, abbr] of Object.entries(US_STATES)) {
      if (normalized.includes(stateName)) {
        state = abbr;
        break;
      }
    }
  }
  
  // Fallback: look for major cities and infer state
  if (!city) {
    // Check for multi-word city names first (e.g., "san francisco", "new york")
    for (const cityName of MAJOR_CITIES) {
      if (cityName.includes(' ') && normalized.includes(cityName)) {
        city = cityName;
        if (!state && CITY_TO_STATE[cityName]) {
          state = CITY_TO_STATE[cityName];
        }
        break;
      }
    }
    
    // Then check single-word city names
    if (!city) {
      for (const cityName of MAJOR_CITIES) {
        if (!cityName.includes(' ') && normalized.includes(cityName)) {
          city = cityName;
          if (!state && CITY_TO_STATE[cityName]) {
            state = CITY_TO_STATE[cityName];
          }
          break;
        }
      }
    }
  } else if (!state && city) {
    // City was found but state wasn't - try to infer from city
    const cityLower = city.toLowerCase();
    if (CITY_TO_STATE[cityLower]) {
      state = CITY_TO_STATE[cityLower];
    }
  }

  // Check if what we captured as "city" is actually a state name
  if (city && !state) {
    const cityLower = city.toLowerCase();
    if (US_STATES[cityLower]) {
      state = US_STATES[cityLower];
      city = undefined; // It was actually a state, not a city
    }
  }

  return {
    city: city ? toTitleCase(city) : undefined,
    state,
    country: 'US', // Default to US for now
  };
}

/**
 * Extract industry/business type from query
 */
function extractIndustry(query: string): { industry: string; businessType: string } {
  const normalized = query.toLowerCase();
  
  // Check compound phrases first (e.g., "pest control", "lawn care")
  for (const [phrase, info] of Object.entries(INDUSTRY_MAP)) {
    if (phrase.includes(' ') && normalized.includes(phrase)) {
      return info;
    }
  }
  
  // Check single words
  const words = normalized.split(/\s+/);
  for (const word of words) {
    const cleaned = word.replace(/[^a-z]/g, '');
    if (INDUSTRY_MAP[cleaned]) {
      return INDUSTRY_MAP[cleaned];
    }
  }
  
  // Fallback: use the first non-modifier noun
  const potentialBusinessType = words
    .filter(w => !MODIFIERS.has(w) && w.length > 2)
    .filter(w => !['in', 'the', 'a', 'an', 'for', 'and', 'or'].includes(w))
    .find(w => !MAJOR_CITIES.has(w) && !US_STATES[w] && !STATE_ABBREVS[w]);
  
  if (potentialBusinessType) {
    return {
      industry: potentialBusinessType,
      businessType: potentialBusinessType,
    };
  }
  
  return { industry: 'business', businessType: 'business' };
}

/**
 * Extract modifiers from query
 */
function extractModifiers(query: string): string[] {
  const words = query.toLowerCase().split(/\s+/);
  return words.filter(w => MODIFIERS.has(w));
}

/**
 * Detect query intent
 */
function detectIntent(query: string, industry: string): ParsedQuery['intent'] {
  // Check patterns first
  for (const { pattern, intent } of INTENT_PATTERNS) {
    if (pattern.test(query) || pattern.test(industry)) {
      return intent;
    }
  }
  
  // Default to local_service for most queries
  return 'local_service';
}

/**
 * Convert string to title case
 */
function toTitleCase(str: string): string {
  return str.replace(/\b\w/g, c => c.toUpperCase());
}

/**
 * Parse a natural language query into structured data
 */
export function parseQuery(rawQuery: string): ParsedQuery {
  // Check cache first
  const cacheKeyStr = cacheKey({ rawQuery });
  const cached = queryCache.get(cacheKeyStr) as ParsedQuery | undefined;
  if (cached) {
    logger.debug('Query cache hit', { query: rawQuery });
    return cached;
  }
  
  const { industry, businessType } = extractIndustry(rawQuery);
  const location = extractLocation(rawQuery);
  const modifiers = extractModifiers(rawQuery);
  const intent = detectIntent(rawQuery, industry);
  
  const parsed: ParsedQuery = {
    industry,
    businessType,
    location,
    modifiers,
    intent,
    rawQuery,
  };
  
  // Cache the result
  queryCache.set(cacheKeyStr, parsed, 1800000); // 30 minutes
  
  logger.info('Query parsed', {
    raw: rawQuery,
    industry,
    businessType,
    location,
    intent,
  });
  
  return parsed;
}

/**
 * Build search query strings for source discovery
 */
export function buildSearchQueries(parsed: ParsedQuery): string[] {
  const { businessType, industry, location } = parsed;
  const locationStr = [location.city, location.state].filter(Boolean).join(', ');
  
  const queries: string[] = [];
  
  // Trade association query
  queries.push(`${industry} association ${location.state || locationStr}`);
  
  // Local directory query
  if (location.city) {
    queries.push(`${location.city} business directory`);
    queries.push(`${location.city} ${businessType}`);
  }
  
  // Industry directory query
  queries.push(`${industry} directory ${location.state || 'USA'}`);
  
  // Review sites with specific location
  queries.push(
    `best ${businessType} ${locationStr} site:yelp.com OR site:bbb.org OR site:yellowpages.com`
  );
  
  // General search
  queries.push(`${businessType} near ${locationStr}`);
  
  return queries;
}
