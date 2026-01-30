/**
 * Dynamic Scraper - Intelligent scraper that adapts to any source
 * 
 * Uses heuristics to find business listings on unfamiliar sites:
 * - Looks for common patterns (tables, lists, cards)
 * - Extracts contact info using regex patterns
 * - Infers email from website domains
 * - Handles pagination when detected
 */

import type { BusinessLead, RankedSource, ParsedQuery } from '../types/index.ts';
import { BaseAgent, agentRegistry } from './base-agent.ts';

// Common CSS selectors for business listings
const LISTING_SELECTORS = [
  '.business-card',
  '.listing-item',
  '.result-item',
  '.company-card',
  '.member-listing',
  '.directory-entry',
  '[itemtype*="LocalBusiness"]',
  '[itemtype*="Organization"]',
];

// Patterns to identify listing containers
const LISTING_PATTERNS = [
  /<div[^>]*class="[^"]*(?:business|listing|result|company|member)[^"]*"[^>]*>/gi,
  /<article[^>]*class="[^"]*(?:business|listing|result|company|member)[^"]*"[^>]*>/gi,
  /<li[^>]*class="[^"]*(?:business|listing|result|company|member)[^"]*"[^>]*>/gi,
];

// Patterns for extracting data
const DATA_PATTERNS = {
  phone: /(?:tel:|phone:|p:|📞|☎)\s*([(\d\s\-).]+)/gi,
  email: /(?:email:|e:|✉|📧)\s*([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi,
  website: /(?:website:|web:|www:|🌐)\s*(https?:\/\/[^\s<>"]+|www\.[^\s<>"]+)/gi,
  address: /(?:address:|location:|📍)\s*([^<\n]+(?:\d{5}(?:-\d{4})?))/gi,
};

/**
 * Simple HTML element extraction (without full DOM parsing)
 */
function extractTextBetween(html: string, start: string, end: string): string[] {
  const results: string[] = [];
  let searchFrom = 0;
  
  while (searchFrom < html.length) {
    const startIdx = html.indexOf(start, searchFrom);
    if (startIdx === -1) break;
    
    const contentStart = startIdx + start.length;
    const endIdx = html.indexOf(end, contentStart);
    if (endIdx === -1) break;
    
    results.push(html.slice(contentStart, endIdx));
    searchFrom = endIdx + end.length;
  }
  
  return results;
}

/**
 * Strip HTML tags and decode entities
 */
function stripHtml(html: string): string {
  return html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extract structured data from JSON-LD if present
 */
function extractJsonLd(html: string): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  const pattern = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  
  let match;
  while ((match = pattern.exec(html)) !== null) {
    try {
      const data = JSON.parse(match[1]);
      if (Array.isArray(data)) {
        results.push(...data);
      } else {
        results.push(data);
      }
    } catch {
      // Invalid JSON, skip
    }
  }
  
  return results;
}

/**
 * Find listing blocks in HTML
 */
function findListingBlocks(html: string): string[] {
  const blocks: string[] = [];
  
  // Try to find repeating patterns that look like listings
  for (const pattern of LISTING_PATTERNS) {
    const matches = html.matchAll(pattern);
    for (const match of matches) {
      // Extract the block until the closing tag
      const startIdx = match.index!;
      const tagMatch = match[0].match(/<(\w+)/);
      if (!tagMatch) continue;
      
      const tagName = tagMatch[1];
      const closeTag = `</${tagName}>`;
      
      // Find matching close tag (simplified, doesn't handle nesting well)
      let depth = 1;
      let searchIdx = startIdx + match[0].length;
      const openPattern = new RegExp(`<${tagName}[\\s>]`, 'gi');
      
      while (depth > 0 && searchIdx < html.length) {
        const nextClose = html.indexOf(closeTag, searchIdx);
        openPattern.lastIndex = searchIdx;
        const nextOpen = openPattern.exec(html);
        
        if (nextClose === -1) break;
        
        if (nextOpen && nextOpen.index < nextClose) {
          depth++;
          searchIdx = nextOpen.index + nextOpen[0].length;
        } else {
          depth--;
          if (depth === 0) {
            blocks.push(html.slice(startIdx, nextClose + closeTag.length));
          }
          searchIdx = nextClose + closeTag.length;
        }
      }
    }
    
    if (blocks.length >= 5) break; // Found enough
  }
  
  return blocks;
}

/**
 * Extract lead from JSON-LD LocalBusiness/Organization
 */
function extractFromJsonLd(
  data: Record<string, unknown>, 
  source: string
): BusinessLead | null {
  const type = data['@type'];
  if (!type) return null;
  
  const types = Array.isArray(type) ? type : [type];
  const isRelevant = types.some((t: string) => 
    t.includes('Business') || 
    t.includes('Organization') ||
    t.includes('LocalBusiness') ||
    t.includes('Store') ||
    t.includes('Restaurant')
  );
  
  if (!isRelevant) return null;
  
  const name = data.name as string;
  if (!name) return null;
  
  const address = data.address as Record<string, unknown>;
  const phone = data.telephone as string;
  const email = data.email as string;
  const website = data.url as string;
  const rating = data.aggregateRating as Record<string, unknown>;
  
  return {
    id: `jsonld:${name.replace(/\s+/g, '_').toLowerCase()}`,
    name: name,
    phone: phone || undefined,
    email: email || undefined,
    website: website || undefined,
    address: address?.streetAddress as string || undefined,
    city: address?.addressLocality as string || undefined,
    state: address?.addressRegion as string || undefined,
    zip: address?.postalCode as string || undefined,
    rating: rating?.ratingValue ? Number(rating.ratingValue) : undefined,
    reviewCount: rating?.reviewCount ? Number(rating.reviewCount) : undefined,
    source,
    sourceUrl: website || '',
    confidence: 0.9, // JSON-LD is structured data
    extractedAt: new Date(),
  };
}

export class DynamicScraper extends BaseAgent {
  constructor() {
    super('dynamic', '*');
  }

  canHandle(_source: RankedSource): boolean {
    // Dynamic scraper is a fallback - handles any source
    return true;
  }

  async scrape(source: RankedSource, query: ParsedQuery): Promise<BusinessLead[]> {
    const html = await this.fetchHTML(source.url);
    const leads: BusinessLead[] = [];

    // 1. Try JSON-LD first (most structured)
    const jsonLdData = extractJsonLd(html);
    for (const data of jsonLdData) {
      const lead = extractFromJsonLd(data, source.name);
      if (lead) {
        leads.push(lead);
      }
      
      // Handle arrays within JSON-LD (like itemListElement)
      const itemList = data.itemListElement as Record<string, unknown>[];
      if (Array.isArray(itemList)) {
        for (const item of itemList) {
          const itemData = item.item as Record<string, unknown> || item;
          const itemLead = extractFromJsonLd(itemData, source.name);
          if (itemLead) {
            leads.push(itemLead);
          }
        }
      }
    }

    // 2. Try to find listing blocks
    if (leads.length < 5) {
      const blocks = findListingBlocks(html);
      
      for (const block of blocks) {
        const lead = this.extractLeadFromBlock(block, source.name, query);
        if (lead && !leads.some(l => l.name === lead.name)) {
          leads.push(lead);
        }
      }
    }

    // 3. Fallback: scan entire page for contact patterns
    if (leads.length === 0) {
      const pageLeads = this.extractFromFullPage(html, source.name, query);
      leads.push(...pageLeads);
    }

    this.logger.info('Dynamic scrape completed', {
      source: source.domain,
      method: leads.length > 0 ? 'success' : 'no-results',
      leadsFound: leads.length,
    });

    return leads;
  }

  private extractLeadFromBlock(
    block: string, 
    source: string,
    query: ParsedQuery
  ): BusinessLead | null {
    const text = stripHtml(block);
    
    // Try to find a business name (usually in a heading)
    const headings = extractTextBetween(block, '<h', '</h');
    let name = '';
    for (const h of headings) {
      const cleanH = stripHtml(h.substring(h.indexOf('>') + 1));
      if (cleanH.length > 3 && cleanH.length < 100) {
        name = this.cleanBusinessName(cleanH);
        break;
      }
    }

    if (!name) {
      // Try strong/b tags
      const strongs = extractTextBetween(block, '<strong>', '</strong>');
      if (strongs.length > 0) {
        name = this.cleanBusinessName(stripHtml(strongs[0]));
      }
    }

    if (!name || name.length < 3) return null;

    // Extract contact info
    const phones = this.extractPhones(text);
    const emails = this.extractEmails(text);
    
    // Extract website
    const websiteMatch = block.match(/href=["'](https?:\/\/[^"'\s]+)["']/i);
    const website = websiteMatch ? websiteMatch[1] : undefined;

    // Extract address (look for patterns with zip codes)
    const addressMatch = text.match(/\d+[^,\n]+,\s*[A-Za-z\s]+,\s*[A-Z]{2}\s*\d{5}/);
    const address = addressMatch ? addressMatch[0] : undefined;

    // Parse address components
    let city, state, zip;
    if (address) {
      const parts = address.split(',').map(p => p.trim());
      if (parts.length >= 2) {
        const lastPart = parts[parts.length - 1];
        const stateZipMatch = lastPart.match(/([A-Z]{2})\s*(\d{5})/);
        if (stateZipMatch) {
          state = stateZipMatch[1];
          zip = stateZipMatch[2];
        }
        city = parts[parts.length - 2];
      }
    }

    // Use query location as fallback
    if (!city && query.location.city) city = query.location.city;
    if (!state && query.location.state) state = query.location.state;

    // Calculate confidence based on available data
    let confidence = 0.4;
    if (phones.length > 0) confidence += 0.15;
    if (emails.length > 0) confidence += 0.2;
    if (website) confidence += 0.1;
    if (address) confidence += 0.15;

    return {
      id: this.generateLeadId(source, name),
      name,
      phone: phones[0],
      email: emails[0],
      website,
      address,
      city,
      state,
      zip,
      source,
      sourceUrl: website || '',
      confidence: Math.min(1, confidence),
      extractedAt: new Date(),
    };
  }

  private extractFromFullPage(
    html: string, 
    source: string,
    query: ParsedQuery
  ): BusinessLead[] {
    const leads: BusinessLead[] = [];
    const text = stripHtml(html);
    
    // Extract all contacts
    const phones = this.extractPhones(text);
    const emails = this.extractEmails(text);
    
    // Try to find business names near contact info
    const lines = text.split(/[\n.]/);
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.length < 3 || line.length > 100) continue;
      
      // Check if this line looks like a business name
      const hasPhoneNearby = phones.some(p => 
        lines.slice(Math.max(0, i - 2), i + 3).join(' ').includes(p.replace(/[()-\s]/g, ''))
      );
      
      if (hasPhoneNearby && /^[A-Z]/.test(line) && !/^\d/.test(line)) {
        // This might be a business name
        const nearbyText = lines.slice(i, i + 5).join(' ');
        const nearbyPhones = phones.filter(p => 
          nearbyText.includes(p.replace(/[()-\s]/g, ''))
        );
        const nearbyEmails = this.extractEmails(nearbyText);
        
        if (nearbyPhones.length > 0 || nearbyEmails.length > 0) {
          leads.push({
            id: this.generateLeadId(source, line),
            name: this.cleanBusinessName(line),
            phone: nearbyPhones[0],
            email: nearbyEmails[0],
            city: query.location.city,
            state: query.location.state,
            source,
            sourceUrl: '',
            confidence: 0.5,
            extractedAt: new Date(),
          });
        }
      }
    }

    return leads.slice(0, 20); // Limit to prevent noise
  }
}

// Register the dynamic scraper as fallback
agentRegistry.register(new DynamicScraper());

export { DynamicScraper as default };
