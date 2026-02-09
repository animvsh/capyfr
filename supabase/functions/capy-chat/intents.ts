/**
 * Intent Classification - Parse and classify user queries
 */

import type { QueryIntent, ParsedQuery } from './types.ts';

// ============= Intent Patterns =============

const INTENT_PATTERNS: Record<QueryIntent, RegExp[]> = {
  // Bulk email outreach intents (check before single email)
  email_outreach: [
    /^(?:email|send\s+emails?\s+to|reach\s+out\s+to|contact)\s+(?:all\s+)?(?:people|employees?|folks|staff|team)?\s*(?:at|from|@)\s+/i,
    /^email\s+everyone\s+(?:at|from|@)\s+/i,
    /^send\s+(?:outreach|cold\s+emails?)\s+to\s+/i,
    /^reach\s+out\s+to\s+(?:all\s+)?(?:\w+\s+)?(?:at|from|@)\s+/i,
    /^cold\s+email\s+/i,
    /^bulk\s+email\s+/i,
    /^email\s+all\s+/i,
  ],
  // Single email intents
  send_email: [
    /^(?:send|write|compose|draft)\s+(?:an?\s+)?email\s+/i,
    /^email\s+(?:to\s+)?[\w\.\-]+@[\w\.\-]+/i,
    /^(?:send|write)\s+(?:a\s+)?message\s+to\s+[\w\.\-]+@[\w\.\-]+/i,
  ],
  read_emails: [
    /^(?:read|check|show|get|fetch|list)\s+(?:my\s+)?(?:emails?|inbox|mail)/i,
    /^(?:what|any)\s+(?:new\s+)?(?:emails?|messages?)\s*/i,
    /^(?:do\s+i\s+have\s+)?(?:any\s+)?(?:new\s+)?(?:emails?|mail)/i,
    /^inbox/i,
    /^(?:show|get)\s+(?:me\s+)?(?:my\s+)?(?:unread|recent)\s+(?:emails?|mail)/i,
  ],
  search_emails: [
    /^(?:search|find)\s+(?:in\s+)?(?:my\s+)?(?:emails?|inbox|mail)\s+/i,
    /^(?:search|find)\s+(?:emails?|messages?)\s+(?:from|about|containing)/i,
    /^(?:emails?|messages?)\s+(?:from|about)\s+/i,
  ],
  discover_businesses: [
    // Explicit find/search patterns
    /^find\s+(?:\w+\s+)*(?:restaurants?|businesses?|companies?|stores?|shops?)\s+/i,
    /^(?:search|look)\s+for\s+(?:\w+\s+)*(?:restaurants?|businesses?|companies?)\s+/i,
    /^(?:get|show)\s+(?:me\s+)?(?:\w+\s+)*(?:restaurants?|businesses?|stores?)\s+/i,
    /^list\s+(?:\w+\s+)*(?:restaurants?|businesses?)\s+/i,
    // Location-based patterns (key fix)
    /(?:restaurants?|businesses?|stores?|shops?|companies?)\s+(?:in|near|around|from)\s+/i,
    // Service provider patterns (plumbers, electricians, etc.)
    /(?:plumbers?|electricians?|contractors?|lawyers?|dentists?|doctors?|salons?|gyms?|mechanics?|roofers?)\s+(?:in|near|around)\s+/i,
    /^find\s+(?:\w+\s+)*(?:plumbers?|electricians?|contractors?|lawyers?|dentists?)\s+/i,
    // Generic "X in Location" pattern for service businesses
    /\b(?:cafe|salon|spa|gym|clinic|firm|agency|studio)\s+(?:in|near|around)\s+/i,
    // "with" patterns for reviews/ratings
    /(?:restaurants?|businesses?|stores?|shops?)\s+with\s+(?:good|great|best|high)\s+/i,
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

  // SMART FALLBACK: If we detected a business type OR industry + location but intent is still general_search,
  // upgrade to discover_businesses (this catches cases like "plumbers in Miami", "tech in austin" that patterns missed)
  if (intent === 'general_search' && (businessType || industry) && location?.city) {
    intent = 'discover_businesses';
  }
  
  // Similarly, if we have a role + industry/company context, upgrade to find_by_role
  if (intent === 'general_search' && role && (industry || businessType)) {
    intent = 'find_by_role';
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
  const lower = query.toLowerCase();
  
  // FIRST: Check for "City, [Full State Name]" pattern (e.g., "Austin, Texas")
  for (const [stateName, stateCode] of Object.entries(US_STATES)) {
    // Pattern: "in/near/around [City], [State Name]"
    const fullStatePattern = new RegExp(
      `(?:in|near|around|from)\\s+([A-Za-z\\s]+),\\s*${stateName}(?:\\s|$|,)`,
      'i'
    );
    const match = lower.match(fullStatePattern);
    if (match) {
      // Clean up city name - remove common prefix words
      let city = match[1].trim();
      city = city.replace(/^(?:the\s+)?(?:city\s+of\s+)?/i, '').trim();
      // Capitalize first letter of each word
      city = city.replace(/\b\w/g, c => c.toUpperCase());
      return {
        city,
        state: stateCode,
        country: 'US',
      };
    }
  }
  
  // Pattern: "in/near/around [City], [State Code]" or "[City], [State Code]"
  const locationPatterns = [
    /(?:in|near|around|from)\s+([A-Za-z\s]+),\s*([A-Z]{2})\b/i,
    /(?:in|near|around|from)\s+([A-Za-z\s]+)\s+([A-Z]{2})\b/i,
    /\b([A-Za-z][A-Za-z\s]{1,30}),\s*([A-Z]{2})\b/i,  // More restrictive - city must start with letter
  ];
  
  // Check for explicit city, state code patterns
  for (const pattern of locationPatterns) {
    const match = query.match(pattern);
    if (match) {
      const stateCode = match[2].toUpperCase();
      // Verify it's a valid state code
      if (Object.values(US_STATES).includes(stateCode)) {
        return {
          city: match[1].trim(),
          state: stateCode,
          country: 'US',
        };
      }
    }
  }
  
  // Check for known city aliases/abbreviations FIRST (before state codes)
  // This ensures "LA" matches Los Angeles, not Louisiana
  const cities: Record<string, { city: string; state: string; country: string }> = {
    'san francisco': { city: 'San Francisco', state: 'CA', country: 'US' },
    'sf': { city: 'San Francisco', state: 'CA', country: 'US' },
    'los angeles': { city: 'Los Angeles', state: 'CA', country: 'US' },
    'new york': { city: 'New York', state: 'NY', country: 'US' },
    'nyc': { city: 'New York', state: 'NY', country: 'US' },
    'ny': { city: 'New York', state: 'NY', country: 'US' },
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
    'la': { city: 'Los Angeles', state: 'CA', country: 'US' },
    'dc': { city: 'Washington', state: 'DC', country: 'US' },
    'vegas': { city: 'Las Vegas', state: 'NV', country: 'US' },
    'philly': { city: 'Philadelphia', state: 'PA', country: 'US' },
  };
  
  for (const [name, loc] of Object.entries(cities)) {
    // For short names (like "la", "dc", "nyc"), require word boundary
    if (name.length <= 3) {
      const regex = new RegExp(`\\b${name}\\b`, 'i');
      if (regex.test(lower)) {
        return loc;
      }
    } else if (lower.includes(name)) {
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
  
  // Check for state name (full name like "california")
  for (const [name, code] of Object.entries(US_STATES)) {
    if (lower.includes(name)) {
      return {
        state: code,
        country: 'US',
      };
    }
  }
  
  // Last resort: check for standalone state code (like "TX", "CA")
  // This is checked last so "LA" matches Los Angeles first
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
    send_email: 'Sending email',
    read_emails: 'Reading emails',
    search_emails: 'Searching emails',
    email_outreach: 'Bulk email outreach',
  };
  return descriptions[intent];
}

export default parseQuery;
