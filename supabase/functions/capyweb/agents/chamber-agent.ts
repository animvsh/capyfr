/**
 * Chamber Agent - Scrapes Chamber of Commerce directories
 * 
 * Chambers of Commerce provide:
 * - Local business listings
 * - Member directories
 * - Contact information (often with emails)
 */

import type { BusinessLead, RankedSource, ParsedQuery } from '../types/index.ts';
import { BaseAgent, agentRegistry } from './base-agent.ts';

export class ChamberAgent extends BaseAgent {
  constructor() {
    super('chamber', 'chamberofcommerce.com');
  }

  canHandle(source: RankedSource): boolean {
    return source.domain.includes('chamber') ||
           source.category === 'business_directory' && 
           source.url.toLowerCase().includes('chamber');
  }

  async scrape(source: RankedSource, query: ParsedQuery): Promise<BusinessLead[]> {
    try {
      const html = await this.fetchHTML(source.url);
      return this.parseListings(html, query, source.url);
    } catch (error) {
      this.logger.error('Chamber scraping failed', { error, url: source.url });
      return [];
    }
  }

  private parseListings(
    html: string, 
    query: ParsedQuery,
    sourceUrl: string
  ): BusinessLead[] {
    const leads: BusinessLead[] = [];
    
    // Try JSON-LD first
    leads.push(...this.extractFromJsonLd(html, query, sourceUrl));
    
    // Try common member directory patterns
    if (leads.length === 0) {
      leads.push(...this.parseDirectoryPatterns(html, query, sourceUrl));
    }
    
    // Try table-based listings
    if (leads.length === 0) {
      leads.push(...this.parseTableListings(html, query, sourceUrl));
    }

    return leads;
  }

  private extractFromJsonLd(
    html: string, 
    query: ParsedQuery,
    sourceUrl: string
  ): BusinessLead[] {
    const leads: BusinessLead[] = [];
    const pattern = /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
    let match;
    
    while ((match = pattern.exec(html)) !== null) {
      try {
        const data = JSON.parse(match[1]);
        const items = data['@graph'] || (Array.isArray(data) ? data : [data]);
        
        for (const item of items) {
          if (item['@type']?.includes('LocalBusiness') || 
              item['@type']?.includes('Organization')) {
            leads.push({
              id: this.generateLeadId('chamber', item.name),
              name: this.cleanBusinessName(item.name),
              phone: item.telephone,
              email: item.email,
              website: item.url,
              address: item.address?.streetAddress,
              city: item.address?.addressLocality || query.location.city,
              state: item.address?.addressRegion || query.location.state,
              zip: item.address?.postalCode,
              source: 'Chamber of Commerce',
              sourceUrl,
              confidence: 0.85,
              extractedAt: new Date(),
            });
          }
        }
      } catch {
        // Invalid JSON
      }
    }
    
    return leads;
  }

  private parseDirectoryPatterns(
    html: string, 
    query: ParsedQuery,
    sourceUrl: string
  ): BusinessLead[] {
    const leads: BusinessLead[] = [];
    
    // Common patterns in chamber directories
    const cardPatterns = [
      /<div[^>]*class="[^"]*member[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi,
      /<div[^>]*class="[^"]*business-listing[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi,
      /<article[^>]*class="[^"]*directory[^"]*"[^>]*>([\s\S]*?)<\/article>/gi,
      /<li[^>]*class="[^"]*directory-item[^"]*"[^>]*>([\s\S]*?)<\/li>/gi,
    ];
    
    for (const pattern of cardPatterns) {
      let match;
      while ((match = pattern.exec(html)) !== null) {
        const card = match[1];
        const lead = this.parseCard(card, query, sourceUrl);
        if (lead) leads.push(lead);
      }
      if (leads.length > 0) break;
    }
    
    return leads;
  }

  private parseCard(
    card: string, 
    query: ParsedQuery,
    sourceUrl: string
  ): BusinessLead | null {
    // Extract name from headings or strong tags
    let name = '';
    const namePatterns = [
      /<h[2-4][^>]*>([^<]+)</i,
      /<a[^>]*class="[^"]*name[^"]*"[^>]*>([^<]+)</i,
      /<strong[^>]*>([^<]+)</i,
      /<span[^>]*class="[^"]*title[^"]*"[^>]*>([^<]+)</i,
    ];
    
    for (const pattern of namePatterns) {
      const match = card.match(pattern);
      if (match) {
        name = this.cleanBusinessName(match[1]);
        break;
      }
    }
    
    if (!name || name.length < 3) return null;
    
    // Extract contact info
    const phones = this.extractPhones(card);
    const emails = this.extractEmails(card);
    
    // Extract website
    const websiteMatch = card.match(/href="(https?:\/\/(?!.*chamber)[^"]+)"/i);
    const website = websiteMatch ? websiteMatch[1] : undefined;
    
    // Extract address
    const addressMatch = card.match(
      /(\d+[^<,]*(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|way|lane|ln|ct|court)[^<]*)/i
    );
    
    // Calculate confidence
    let confidence = 0.6;
    if (phones.length > 0) confidence += 0.1;
    if (emails.length > 0) confidence += 0.15;
    if (website) confidence += 0.1;
    
    return {
      id: this.generateLeadId('chamber', name),
      name,
      phone: phones[0],
      email: emails[0],
      website,
      address: addressMatch?.[1],
      city: query.location.city,
      state: query.location.state,
      source: 'Chamber of Commerce',
      sourceUrl,
      confidence: Math.min(1, confidence),
      extractedAt: new Date(),
    };
  }

  private parseTableListings(
    html: string, 
    query: ParsedQuery,
    sourceUrl: string
  ): BusinessLead[] {
    const leads: BusinessLead[] = [];
    
    // Find table rows
    const rowPattern = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let match;
    let isHeader = true;
    
    while ((match = rowPattern.exec(html)) !== null) {
      if (isHeader) {
        isHeader = false;
        continue;
      }
      
      const row = match[1];
      
      // Extract cells
      const cells: string[] = [];
      const cellPattern = /<td[^>]*>([\s\S]*?)<\/td>/gi;
      let cellMatch;
      while ((cellMatch = cellPattern.exec(row)) !== null) {
        cells.push(cellMatch[1].replace(/<[^>]+>/g, '').trim());
      }
      
      if (cells.length >= 2) {
        const name = this.cleanBusinessName(cells[0]);
        if (name.length > 3) {
          const phones = this.extractPhones(row);
          const emails = this.extractEmails(row);
          
          leads.push({
            id: this.generateLeadId('chamber', name),
            name,
            phone: phones[0] || cells.find(c => /\d{3}.*\d{4}/.test(c)),
            email: emails[0],
            city: query.location.city,
            state: query.location.state,
            source: 'Chamber of Commerce',
            sourceUrl,
            confidence: 0.7,
            extractedAt: new Date(),
          });
        }
      }
    }
    
    return leads;
  }
}

// Register the agent
agentRegistry.register(new ChamberAgent());

export { ChamberAgent as default };
