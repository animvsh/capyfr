/**
 * Yelp Source - Search businesses on Yelp
 * Uses Yelp Fusion API if available, falls back to scraping
 */

import type { Business } from '../../types.ts';

const YELP_API_KEY = Deno.env.get('YELP_API_KEY');

interface YelpBusiness {
  id: string;
  name: string;
  phone?: string;
  url: string;
  rating?: number;
  review_count?: number;
  price?: string;
  is_closed?: boolean;
  categories?: Array<{ title: string }>;
  location?: {
    address1?: string;
    city?: string;
    state?: string;
    zip_code?: string;
  };
}

/**
 * Search Yelp for businesses
 */
export async function searchYelp(term: string, location: string): Promise<Business[]> {
  if (YELP_API_KEY) {
    return searchViaApi(term, location);
  }
  return searchViaScraping(term, location);
}

/**
 * Search using Yelp Fusion API
 */
async function searchViaApi(term: string, location: string): Promise<Business[]> {
  const url = new URL('https://api.yelp.com/v3/businesses/search');
  url.searchParams.set('term', term);
  url.searchParams.set('location', location);
  url.searchParams.set('limit', '20');
  url.searchParams.set('sort_by', 'rating');

  try {
    const response = await fetch(url.toString(), {
      headers: {
        'Authorization': `Bearer ${YELP_API_KEY}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Yelp API error: ${response.status}`);
    }

    const data = await response.json();
    const businesses: YelpBusiness[] = data.businesses || [];

    return businesses.map(biz => ({
      id: `yelp:${biz.id}`,
      name: cleanBusinessName(biz.name),
      phone: biz.phone ? normalizePhone(biz.phone) : undefined,
      website: biz.url, // Yelp page, not actual website
      address: biz.location?.address1,
      city: biz.location?.city,
      state: biz.location?.state,
      zip: biz.location?.zip_code,
      rating: biz.rating,
      reviewCount: biz.review_count,
      categories: biz.categories?.map(c => c.title),
      source: 'Yelp',
      sourceUrl: biz.url,
      confidence: 0.9,
      extractedAt: new Date(),
      rawData: {
        priceLevel: biz.price,
        isClosed: biz.is_closed,
      },
    }));
  } catch (error) {
    console.error('Yelp API error:', error);
    return searchViaScraping(term, location);
  }
}

/**
 * Scrape Yelp (fallback when no API key)
 */
async function searchViaScraping(term: string, location: string): Promise<Business[]> {
  const searchTerm = encodeURIComponent(term);
  const searchLoc = encodeURIComponent(location);
  const url = `https://www.yelp.com/search?find_desc=${searchTerm}&find_loc=${searchLoc}`;

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
      },
    });

    if (!response.ok) {
      console.warn(`Yelp scraping returned ${response.status}`);
      return [];
    }

    const html = await response.text();
    return parseYelpHtml(html, location);
  } catch (error) {
    console.error('Yelp scraping error:', error);
    return [];
  }
}

/**
 * Parse Yelp search results HTML
 */
function parseYelpHtml(html: string, location: string): Business[] {
  const leads: Business[] = [];

  // Yelp embeds data in JSON script tags
  const jsonPattern = /<!--\s*(\{"searchPageProps":[\s\S]*?})\s*-->/g;
  let match;

  while ((match = jsonPattern.exec(html)) !== null) {
    try {
      const data = JSON.parse(match[1]);
      const businesses = data.searchPageProps?.mainContentComponentsListProps || [];

      for (const item of businesses) {
        if (item.searchResultBusiness) {
          const biz = item.searchResultBusiness;
          leads.push({
            id: `yelp:${biz.businessId || biz.name.replace(/\s/g, '_')}`,
            name: cleanBusinessName(biz.name),
            phone: biz.phone ? normalizePhone(biz.phone) : undefined,
            address: biz.addressLines?.[0],
            city: extractCity(location),
            state: extractState(location),
            rating: biz.rating,
            reviewCount: biz.reviewCount,
            categories: biz.categories?.map((c: { title: string }) => c.title),
            source: 'Yelp',
            sourceUrl: `https://www.yelp.com${biz.businessUrl || ''}`,
            confidence: 0.8,
            extractedAt: new Date(),
          });
        }
      }
    } catch {
      // Invalid JSON, continue
    }
  }

  // Fallback: basic pattern matching
  if (leads.length === 0) {
    const bizPattern = /<a[^>]*href="\/biz\/([^"?]+)[^"]*"[^>]*>([^<]+)</gi;
    
    while ((match = bizPattern.exec(html)) !== null) {
      const slug = match[1];
      const name = cleanBusinessName(match[2]);
      
      if (name.length > 3 && name.length < 100 && !leads.some(l => l.name === name)) {
        leads.push({
          id: `yelp:${slug}`,
          name,
          city: extractCity(location),
          state: extractState(location),
          source: 'Yelp',
          sourceUrl: `https://www.yelp.com/biz/${slug}`,
          confidence: 0.6,
          extractedAt: new Date(),
        });
      }
    }
  }

  return leads.slice(0, 20);
}

// ============= Helpers =============

function cleanBusinessName(name: string): string {
  return name
    .replace(/\s+/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#\d+;/g, '')
    .trim();
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits[0] === '1') {
    return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return phone;
}

function extractCity(location: string): string {
  const parts = location.split(',').map(s => s.trim());
  return parts[0] || '';
}

function extractState(location: string): string {
  const parts = location.split(',').map(s => s.trim());
  if (parts.length >= 2) {
    // Try to extract state code
    const stateMatch = parts[1].match(/([A-Z]{2})/);
    if (stateMatch) return stateMatch[1];
    return parts[1].split(' ')[0];
  }
  return '';
}

export default searchYelp;
