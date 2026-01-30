/**
 * Yelp Agent - Scrapes Yelp business listings
 * 
 * Yelp provides:
 * - Ratings and review counts
 * - Categories and price range
 * - Phone and address
 * - Business website
 */

import type { BusinessLead, RankedSource, ParsedQuery } from '../types/index.ts';
import { BaseAgent, agentRegistry } from './base-agent.ts';

export class YelpAgent extends BaseAgent {
  private apiKey: string | undefined;

  constructor() {
    super('yelp', 'yelp.com');
    this.apiKey = Deno.env.get('YELP_API_KEY');
  }

  canHandle(source: RankedSource): boolean {
    return source.domain.includes('yelp.com');
  }

  async scrape(source: RankedSource, query: ParsedQuery): Promise<BusinessLead[]> {
    // Prefer API if available
    if (this.apiKey) {
      return this.scrapeViaApi(query);
    }
    
    // Fallback to HTML
    return this.scrapeViaHtml(source.url, query);
  }

  private async scrapeViaApi(query: ParsedQuery): Promise<BusinessLead[]> {
    const url = new URL('https://api.yelp.com/v3/businesses/search');
    url.searchParams.set('term', query.businessType);
    url.searchParams.set('location', `${query.location.city}, ${query.location.state}`);
    url.searchParams.set('limit', '20');
    
    try {
      const response = await this.fetchJSON<YelpSearchResponse>(url.toString(), {
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
        },
      });

      return (response.businesses || []).map(biz => ({
        id: this.generateLeadId('yelp', biz.id),
        name: this.cleanBusinessName(biz.name),
        phone: biz.phone ? this.normalizePhone(biz.phone) : undefined,
        address: biz.location?.address1,
        city: biz.location?.city || query.location.city,
        state: biz.location?.state || query.location.state,
        zip: biz.location?.zip_code,
        website: biz.url, // Yelp page, not business website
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
      this.logger.error('Yelp API failed', { error });
      return [];
    }
  }

  private async scrapeViaHtml(url: string, query: ParsedQuery): Promise<BusinessLead[]> {
    // Yelp heavily blocks scraping, so this is minimal
    this.logger.warn('Scraping Yelp without API key - limited functionality');
    
    // Build search URL
    const searchUrl = this.buildSearchUrl(query);
    
    try {
      const html = await this.fetchHTML(searchUrl);
      return this.parseListings(html, query);
    } catch (error) {
      this.logger.error('Yelp HTML scraping failed', { error });
      return [];
    }
  }

  private buildSearchUrl(query: ParsedQuery): string {
    const term = encodeURIComponent(query.businessType);
    const location = encodeURIComponent(
      `${query.location.city}, ${query.location.state}`
    );
    return `https://www.yelp.com/search?find_desc=${term}&find_loc=${location}`;
  }

  private parseListings(html: string, query: ParsedQuery): BusinessLead[] {
    const leads: BusinessLead[] = [];
    
    // Yelp includes data in script tags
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
              id: this.generateLeadId('yelp', biz.businessId || biz.name),
              name: this.cleanBusinessName(biz.name),
              phone: biz.phone,
              address: biz.addressLines?.[0],
              city: query.location.city,
              state: query.location.state,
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
        // Invalid JSON, try fallback patterns
      }
    }

    // Fallback: basic pattern matching
    if (leads.length === 0) {
      const namePattern = /<a[^>]*class="[^"]*css-[^"]*"[^>]*href="\/biz\/([^"]+)"[^>]*>([^<]+)</gi;
      
      while ((match = namePattern.exec(html)) !== null) {
        const slug = match[1];
        const name = this.cleanBusinessName(match[2]);
        
        if (name.length > 3) {
          leads.push({
            id: this.generateLeadId('yelp', slug),
            name,
            city: query.location.city,
            state: query.location.state,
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
}

// Types for Yelp API
interface YelpSearchResponse {
  businesses?: YelpBusiness[];
}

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

// Register the agent
agentRegistry.register(new YelpAgent());

export { YelpAgent as default };
