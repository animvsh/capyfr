/**
 * BBB Agent - Scrapes Better Business Bureau listings
 * 
 * BBB provides high-quality data with:
 * - Accreditation status
 * - Business ratings (A+ to F)
 * - Contact information
 * - Years in business
 */

import type { BusinessLead, RankedSource, ParsedQuery } from '../types/index.ts';
import { BaseAgent, agentRegistry } from './base-agent.ts';

export class BBBAgent extends BaseAgent {
  constructor() {
    super('bbb', 'bbb.org');
  }

  canHandle(source: RankedSource): boolean {
    return source.domain.includes('bbb.org');
  }

  async scrape(source: RankedSource, query: ParsedQuery): Promise<BusinessLead[]> {
    // Construct BBB search URL
    const searchUrl = this.buildSearchUrl(query);
    
    try {
      const html = await this.fetchHTML(searchUrl);
      return this.parseListings(html, query);
    } catch (error) {
      this.logger.error('BBB scraping failed', { error });
      return [];
    }
  }

  private buildSearchUrl(query: ParsedQuery): string {
    const location = [query.location.city, query.location.state]
      .filter(Boolean)
      .join(', ');
    
    const searchTerm = encodeURIComponent(query.businessType);
    const locationEncoded = encodeURIComponent(location);
    
    return `https://www.bbb.org/search?find_country=USA&find_text=${searchTerm}&find_loc=${locationEncoded}&page=1`;
  }

  private parseListings(html: string, query: ParsedQuery): BusinessLead[] {
    const leads: BusinessLead[] = [];
    
    // BBB uses structured JSON-LD data
    const jsonLdPattern = /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
    let match;
    
    while ((match = jsonLdPattern.exec(html)) !== null) {
      try {
        const data = JSON.parse(match[1]);
        const lead = this.extractFromJsonLd(data, query);
        if (lead) leads.push(lead);
      } catch {
        // Invalid JSON, skip
      }
    }

    // Fallback: parse HTML patterns
    if (leads.length === 0) {
      leads.push(...this.parseHtmlListings(html, query));
    }

    return leads;
  }

  private extractFromJsonLd(
    data: Record<string, unknown>,
    query: ParsedQuery
  ): BusinessLead | null {
    if (!data.name || typeof data.name !== 'string') return null;
    
    const address = data.address as Record<string, unknown>;
    
    return {
      id: this.generateLeadId('bbb', data.name as string),
      name: this.cleanBusinessName(data.name as string),
      phone: data.telephone as string || undefined,
      email: data.email as string || undefined,
      website: data.url as string || undefined,
      address: address?.streetAddress as string || undefined,
      city: address?.addressLocality as string || query.location.city,
      state: address?.addressRegion as string || query.location.state,
      zip: address?.postalCode as string || undefined,
      source: 'BBB',
      sourceUrl: data.url as string || 'https://www.bbb.org',
      confidence: 0.9,
      extractedAt: new Date(),
      rawData: {
        accredited: data.isAccreditedBusiness,
        rating: data.reviewRating,
      },
    };
  }

  private parseHtmlListings(html: string, query: ParsedQuery): BusinessLead[] {
    const leads: BusinessLead[] = [];
    
    // Pattern for BBB result cards
    const cardPattern = /<div[^>]*class="[^"]*result-item[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/gi;
    let match;
    
    while ((match = cardPattern.exec(html)) !== null) {
      const card = match[1];
      
      // Extract business name
      const nameMatch = card.match(/<a[^>]*class="[^"]*business-name[^"]*"[^>]*>([^<]+)</i);
      if (!nameMatch) continue;
      
      const name = this.cleanBusinessName(nameMatch[1]);
      
      // Extract phone
      const phoneMatch = card.match(/href="tel:([^"]+)"/i);
      const phone = phoneMatch ? this.normalizePhone(phoneMatch[1]) : undefined;
      
      // Extract address
      const addressMatch = card.match(/<p[^>]*class="[^"]*address[^"]*"[^>]*>([^<]+)/i);
      const address = addressMatch ? addressMatch[1].trim() : undefined;
      
      // Extract URL
      const urlMatch = card.match(/href="(https?:\/\/www\.bbb\.org\/[^"]+)"/i);
      const sourceUrl = urlMatch ? urlMatch[1] : 'https://www.bbb.org';
      
      // Extract rating (A+, A, B+, etc.)
      const ratingMatch = card.match(/rating[^>]*>([A-F][+\-]?)</i);
      
      leads.push({
        id: this.generateLeadId('bbb', name),
        name,
        phone,
        address,
        city: query.location.city,
        state: query.location.state,
        source: 'BBB',
        sourceUrl,
        confidence: 0.85,
        extractedAt: new Date(),
        rawData: ratingMatch ? { bbbRating: ratingMatch[1] } : undefined,
      });
    }

    return leads;
  }
}

// Register the agent
agentRegistry.register(new BBBAgent());

export { BBBAgent as default };
