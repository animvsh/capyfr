/**
 * Source Discovery Engine - Dynamically discover relevant business directories
 * 
 * This engine uses meta-search to find the best sources for a given query,
 * rather than relying on a hardcoded list of sites.
 */

import type { 
  DiscoveredSource, 
  ParsedQuery, 
  SourceCategory, 
  DataRichness, 
  Scrapability 
} from '../types/index.ts';
import { buildSearchQueries } from './query-parser.ts';
import { 
  createLogger, 
  sourceCache, 
  cacheKey, 
  withRetry, 
  circuitRegistry,
  metrics 
} from '../utils/index.ts';

const logger = createLogger('source-discovery');

// Known trusted domains with pre-computed metadata
const KNOWN_SOURCES: Record<string, Partial<DiscoveredSource>> = {
  'yelp.com': {
    name: 'Yelp',
    category: 'review_site',
    trustScore: 0.9,
    richness: {
      hasEmail: false,
      hasPhone: true,
      hasAddress: true,
      hasWebsite: true,
      hasRating: true,
      hasReviews: true,
      richScore: 0.8,
    },
    scrapability: {
      requiresJS: true,
      hasAntiBot: true,
      hasPagination: true,
      estimatedDifficulty: 'medium',
    },
  },
  'bbb.org': {
    name: 'Better Business Bureau',
    category: 'business_directory',
    trustScore: 0.95,
    richness: {
      hasEmail: true,
      hasPhone: true,
      hasAddress: true,
      hasWebsite: true,
      hasRating: true,
      hasReviews: true,
      richScore: 0.9,
    },
    scrapability: {
      requiresJS: false,
      hasAntiBot: false,
      hasPagination: true,
      estimatedDifficulty: 'easy',
    },
  },
  'yellowpages.com': {
    name: 'Yellow Pages',
    category: 'business_directory',
    trustScore: 0.8,
    richness: {
      hasEmail: false,
      hasPhone: true,
      hasAddress: true,
      hasWebsite: true,
      hasRating: true,
      hasReviews: false,
      richScore: 0.7,
    },
    scrapability: {
      requiresJS: false,
      hasAntiBot: true,
      hasPagination: true,
      estimatedDifficulty: 'medium',
    },
  },
  'angieslist.com': {
    name: 'Angi',
    category: 'review_site',
    trustScore: 0.85,
    richness: {
      hasEmail: false,
      hasPhone: true,
      hasAddress: true,
      hasWebsite: true,
      hasRating: true,
      hasReviews: true,
      richScore: 0.8,
    },
    scrapability: {
      requiresJS: true,
      hasAntiBot: true,
      hasPagination: true,
      estimatedDifficulty: 'hard',
    },
  },
  'homeadvisor.com': {
    name: 'HomeAdvisor',
    category: 'industry_directory',
    trustScore: 0.85,
    richness: {
      hasEmail: false,
      hasPhone: true,
      hasAddress: true,
      hasWebsite: false,
      hasRating: true,
      hasReviews: true,
      richScore: 0.75,
    },
    scrapability: {
      requiresJS: true,
      hasAntiBot: true,
      hasPagination: true,
      estimatedDifficulty: 'hard',
    },
  },
  'manta.com': {
    name: 'Manta',
    category: 'business_directory',
    trustScore: 0.7,
    richness: {
      hasEmail: true,
      hasPhone: true,
      hasAddress: true,
      hasWebsite: true,
      hasRating: false,
      hasReviews: false,
      richScore: 0.65,
    },
    scrapability: {
      requiresJS: false,
      hasAntiBot: false,
      hasPagination: true,
      estimatedDifficulty: 'easy',
    },
  },
  'thumbtack.com': {
    name: 'Thumbtack',
    category: 'industry_directory',
    trustScore: 0.8,
    richness: {
      hasEmail: false,
      hasPhone: true,
      hasAddress: false,
      hasWebsite: false,
      hasRating: true,
      hasReviews: true,
      richScore: 0.6,
    },
    scrapability: {
      requiresJS: true,
      hasAntiBot: true,
      hasPagination: true,
      estimatedDifficulty: 'hard',
    },
  },
  'chamberofcommerce.com': {
    name: 'Chamber of Commerce',
    category: 'business_directory',
    trustScore: 0.85,
    richness: {
      hasEmail: true,
      hasPhone: true,
      hasAddress: true,
      hasWebsite: true,
      hasRating: false,
      hasReviews: false,
      richScore: 0.7,
    },
    scrapability: {
      requiresJS: false,
      hasAntiBot: false,
      hasPagination: true,
      estimatedDifficulty: 'easy',
    },
  },
};

// Category-specific source patterns
const CATEGORY_PATTERNS: Record<string, SourceCategory> = {
  'association': 'trade_association',
  'chamber': 'business_directory',
  'directory': 'local_directory',
  'reviews': 'review_site',
  'yelp': 'review_site',
  'bbb': 'business_directory',
  'government': 'government_registry',
  '.gov': 'government_registry',
  'linkedin': 'social_media',
  'facebook': 'social_media',
};

interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

/**
 * Perform a web search (using Brave Search API or similar)
 */
async function performSearch(query: string): Promise<SearchResult[]> {
  const apiKey = Deno.env.get('BRAVE_API_KEY');
  
  if (!apiKey) {
    logger.warn('No BRAVE_API_KEY configured, using mock results');
    return mockSearchResults(query);
  }
  
  const circuit = circuitRegistry.get('brave-search');
  
  return circuit.execute(async () => {
    return withRetry(async () => {
      const url = new URL('https://api.search.brave.com/res/v1/web/search');
      url.searchParams.set('q', query);
      url.searchParams.set('count', '20');
      
      const response = await fetch(url.toString(), {
        headers: {
          'Accept': 'application/json',
          'X-Subscription-Token': apiKey,
        },
      });
      
      if (!response.ok) {
        throw new Error(`Brave search failed: ${response.status}`);
      }
      
      const data = await response.json();
      
      return (data.web?.results || []).map((r: { title: string; url: string; description: string }) => ({
        title: r.title,
        url: r.url,
        snippet: r.description,
      }));
    }, { maxAttempts: 3 }, 'brave-search');
  });
}

/**
 * Mock search results for testing without API key
 */
function mockSearchResults(query: string): SearchResult[] {
  const results: SearchResult[] = [];
  
  // Return some known sources based on query
  if (query.includes('yelp.com') || query.includes('bbb.org')) {
    results.push({
      title: 'Business Reviews - Yelp',
      url: 'https://www.yelp.com/search?find_desc=plumbers',
      snippet: 'Find local plumbers and read reviews',
    });
    results.push({
      title: 'BBB Business Directory',
      url: 'https://www.bbb.org/search',
      snippet: 'Better Business Bureau listings',
    });
  }
  
  if (query.includes('directory')) {
    results.push({
      title: 'Yellow Pages',
      url: 'https://www.yellowpages.com/search',
      snippet: 'Business directory listings',
    });
    results.push({
      title: 'Manta Business Directory',
      url: 'https://www.manta.com/search',
      snippet: 'Company information and contacts',
    });
  }
  
  if (query.includes('association')) {
    results.push({
      title: 'Chamber of Commerce',
      url: 'https://www.chamberofcommerce.com/search',
      snippet: 'Local business association',
    });
  }
  
  return results;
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
 * Categorize a source based on URL and content
 */
function categorizeSource(url: string, title: string, snippet: string): SourceCategory {
  const combined = `${url} ${title} ${snippet}`.toLowerCase();
  
  for (const [pattern, category] of Object.entries(CATEGORY_PATTERNS)) {
    if (combined.includes(pattern)) {
      return category;
    }
  }
  
  return 'aggregator';
}

/**
 * Estimate data richness for unknown sources
 */
function estimateRichness(url: string, snippet: string): DataRichness {
  const combined = `${url} ${snippet}`.toLowerCase();
  
  const hasEmail = combined.includes('email') || combined.includes('contact');
  const hasPhone = combined.includes('phone') || combined.includes('call');
  const hasAddress = combined.includes('address') || combined.includes('location');
  const hasWebsite = combined.includes('website') || combined.includes('visit');
  const hasRating = combined.includes('rating') || combined.includes('stars');
  const hasReviews = combined.includes('review');
  
  const richScore = [hasEmail, hasPhone, hasAddress, hasWebsite, hasRating, hasReviews]
    .filter(Boolean).length / 6;
  
  return {
    hasEmail,
    hasPhone,
    hasAddress,
    hasWebsite,
    hasRating,
    hasReviews,
    richScore,
  };
}

/**
 * Estimate scrapability for unknown sources
 */
function estimateScrapability(url: string): Scrapability {
  const domain = extractDomain(url);
  
  // Known difficult sites
  const hardSites = ['linkedin.com', 'facebook.com', 'google.com', 'bing.com'];
  const blockedSites = ['amazon.com', 'apple.com'];
  
  if (blockedSites.some(s => domain.includes(s))) {
    return {
      requiresJS: true,
      hasAntiBot: true,
      hasPagination: false,
      estimatedDifficulty: 'blocked',
    };
  }
  
  if (hardSites.some(s => domain.includes(s))) {
    return {
      requiresJS: true,
      hasAntiBot: true,
      hasPagination: true,
      estimatedDifficulty: 'hard',
    };
  }
  
  // Government sites are usually easy
  if (url.includes('.gov')) {
    return {
      requiresJS: false,
      hasAntiBot: false,
      hasPagination: true,
      estimatedDifficulty: 'easy',
    };
  }
  
  // Default: medium difficulty
  return {
    requiresJS: false,
    hasAntiBot: false,
    hasPagination: true,
    estimatedDifficulty: 'medium',
  };
}

/**
 * Calculate relevance score based on query match
 */
function calculateRelevance(
  result: SearchResult, 
  query: ParsedQuery
): number {
  let score = 0.5; // Base score
  
  const combined = `${result.title} ${result.snippet}`.toLowerCase();
  
  // Industry match
  if (combined.includes(query.industry.toLowerCase())) {
    score += 0.2;
  }
  
  // Business type match
  if (combined.includes(query.businessType.toLowerCase())) {
    score += 0.15;
  }
  
  // Location match
  if (query.location.city && combined.includes(query.location.city.toLowerCase())) {
    score += 0.1;
  }
  if (query.location.state && combined.includes(query.location.state.toLowerCase())) {
    score += 0.05;
  }
  
  return Math.min(1, score);
}

/**
 * Discover sources for a given query
 */
export async function discoverSources(query: ParsedQuery): Promise<DiscoveredSource[]> {
  // Check cache first
  const cacheKeyStr = cacheKey({
    industry: query.industry,
    location: `${query.location.city}-${query.location.state}`,
  });
  
  const cached = sourceCache.get(cacheKeyStr) as DiscoveredSource[] | undefined;
  if (cached) {
    logger.info('Source cache hit', { 
      industry: query.industry, 
      count: cached.length 
    });
    return cached;
  }
  
  logger.info('Discovering sources', { query: query.rawQuery });
  
  const searchQueries = buildSearchQueries(query);
  const allResults: SearchResult[] = [];
  
  // Execute searches in parallel
  const searchPromises = searchQueries.map(async (sq) => {
    try {
      const results = await performSearch(sq);
      return results.map(r => ({ ...r, searchQuery: sq }));
    } catch (error) {
      logger.warn(`Search failed for query: ${sq}`, { 
        error: error instanceof Error ? error.message : String(error) 
      });
      return [];
    }
  });
  
  const searchResults = await Promise.all(searchPromises);
  for (const results of searchResults) {
    allResults.push(...results);
  }
  
  // Deduplicate by domain
  const seenDomains = new Set<string>();
  const uniqueResults: Array<SearchResult & { searchQuery: string }> = [];
  
  for (const result of allResults) {
    const domain = extractDomain(result.url);
    if (domain && !seenDomains.has(domain)) {
      seenDomains.add(domain);
      uniqueResults.push(result as SearchResult & { searchQuery: string });
    }
  }
  
  // Convert to DiscoveredSource objects
  const sources: DiscoveredSource[] = uniqueResults.map((result) => {
    const domain = extractDomain(result.url);
    const knownSource = KNOWN_SOURCES[domain];
    
    if (knownSource) {
      return {
        url: result.url,
        domain,
        name: knownSource.name || domain,
        category: knownSource.category || 'aggregator',
        relevanceScore: calculateRelevance(result, query),
        trustScore: knownSource.trustScore || 0.5,
        richness: knownSource.richness || estimateRichness(result.url, result.snippet),
        scrapability: knownSource.scrapability || estimateScrapability(result.url),
        discoveredAt: new Date(),
        searchQuery: result.searchQuery,
      } as DiscoveredSource;
    }
    
    return {
      url: result.url,
      domain,
      name: domain,
      category: categorizeSource(result.url, result.title, result.snippet),
      relevanceScore: calculateRelevance(result, query),
      trustScore: 0.5, // Unknown sources get neutral trust
      richness: estimateRichness(result.url, result.snippet),
      scrapability: estimateScrapability(result.url),
      discoveredAt: new Date(),
      searchQuery: result.searchQuery,
    };
  });
  
  // Filter out blocked sources
  const viableSources = sources.filter(
    s => s.scrapability.estimatedDifficulty !== 'blocked'
  );
  
  // Cache results
  sourceCache.set(cacheKeyStr, viableSources, 86400000); // 24 hours
  
  // Record metrics
  metrics.recordDiscovery(viableSources.length);
  
  logger.info('Sources discovered', {
    query: query.rawQuery,
    totalFound: sources.length,
    viable: viableSources.length,
    categories: [...new Set(viableSources.map(s => s.category))],
  });
  
  return viableSources;
}

/**
 * Get sources from the known list (fallback if discovery fails)
 */
export function getKnownSources(query: ParsedQuery): DiscoveredSource[] {
  return Object.entries(KNOWN_SOURCES).map(([domain, data]) => ({
    url: `https://www.${domain}/search`,
    domain,
    name: data.name || domain,
    category: data.category || 'aggregator',
    relevanceScore: 0.7, // Default relevance for known sources
    trustScore: data.trustScore || 0.7,
    richness: data.richness || {
      hasEmail: false,
      hasPhone: true,
      hasAddress: true,
      hasWebsite: false,
      hasRating: false,
      hasReviews: false,
      richScore: 0.5,
    },
    scrapability: data.scrapability || {
      requiresJS: false,
      hasAntiBot: false,
      hasPagination: true,
      estimatedDifficulty: 'medium' as const,
    },
    discoveredAt: new Date(),
    searchQuery: query.rawQuery,
  }));
}
