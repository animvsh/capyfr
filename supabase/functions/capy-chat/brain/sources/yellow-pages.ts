/**
 * Yellow Pages Source - Scrape business listings from yellowpages.com
 */

import type { Business } from '../../types.ts';

/**
 * Scrape Yellow Pages for businesses
 */
export async function scrapeYellowPages(category: string, location: string): Promise<Business[]> {
  // Format: search term and location into URL-friendly format
  const searchTerm = encodeURIComponent(category.toLowerCase().replace(/\s+/g, '-'));
  const searchLoc = encodeURIComponent(formatLocation(location));
  
  const url = `https://www.yellowpages.com/search?search_terms=${searchTerm}&geo_location_terms=${searchLoc}`;

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
        'Referer': 'https://www.yellowpages.com/',
      },
    });

    if (!response.ok) {
      console.warn(`Yellow Pages returned ${response.status}`);
      return [];
    }

    const html = await response.text();
    return parseYellowPagesHtml(html, location);
  } catch (error) {
    console.error('Yellow Pages scraping error:', error);
    return [];
  }
}

/**
 * Parse Yellow Pages HTML
 */
function parseYellowPagesHtml(html: string, location: string): Business[] {
  const leads: Business[] = [];

  // Try to find JSON-LD first
  const jsonLdMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  
  for (const match of jsonLdMatches) {
    try {
      const data = JSON.parse(match[1]);
      const items = Array.isArray(data) ? data : [data];
      
      for (const item of items) {
        if (item['@type'] === 'LocalBusiness' || item['@type']?.includes('Business')) {
          const address = item.address || {};
          leads.push({
            id: `yp:${(item.name || '').replace(/\s/g, '_')}`,
            name: item.name,
            phone: item.telephone,
            website: item.url,
            address: address.streetAddress,
            city: address.addressLocality,
            state: address.addressRegion,
            zip: address.postalCode,
            rating: item.aggregateRating?.ratingValue,
            reviewCount: item.aggregateRating?.reviewCount,
            source: 'Yellow Pages',
            sourceUrl: item.url || '',
            confidence: 0.85,
            extractedAt: new Date(),
          });
        }
      }
    } catch {
      // Invalid JSON, continue
    }
  }

  // Fallback: HTML pattern matching
  if (leads.length === 0) {
    // Look for business result divs
    const resultPattern = /<div[^>]*class="[^"]*result[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;
    let match;

    while ((match = resultPattern.exec(html)) !== null) {
      const block = match[1];
      
      // Extract name
      const nameMatch = block.match(/<a[^>]*class="[^"]*business-name[^"]*"[^>]*>([^<]+)</i);
      if (!nameMatch) continue;
      const name = cleanText(nameMatch[1]);
      
      // Extract phone
      const phoneMatch = block.match(/data-phone="([^"]+)"/i) || 
                         block.match(/<div[^>]*class="[^"]*phone[^"]*"[^>]*>([^<]+)</i);
      const phone = phoneMatch ? normalizePhone(phoneMatch[1]) : undefined;
      
      // Extract address
      const streetMatch = block.match(/<div[^>]*class="[^"]*street-address[^"]*"[^>]*>([^<]+)</i);
      const localityMatch = block.match(/<div[^>]*class="[^"]*locality[^"]*"[^>]*>([^<]+)</i);
      
      // Extract website
      const websiteMatch = block.match(/<a[^>]*class="[^"]*track-visit-website[^"]*"[^>]*href="([^"]+)"/i);
      
      // Extract categories
      const catMatches = block.matchAll(/<a[^>]*class="[^"]*categories[^"]*"[^>]*>([^<]+)</gi);
      const categories: string[] = [];
      for (const cm of catMatches) {
        categories.push(cleanText(cm[1]));
      }

      // Parse locality into city, state, zip
      const locality = localityMatch ? cleanText(localityMatch[1]) : '';
      const locParts = parseLocality(locality);

      if (name && name.length > 2) {
        leads.push({
          id: `yp:${name.replace(/\s/g, '_').toLowerCase()}`,
          name,
          phone,
          website: websiteMatch ? websiteMatch[1] : undefined,
          address: streetMatch ? cleanText(streetMatch[1]) : undefined,
          city: locParts.city || extractCity(location),
          state: locParts.state || extractState(location),
          zip: locParts.zip,
          categories: categories.length > 0 ? categories : undefined,
          source: 'Yellow Pages',
          sourceUrl: `https://www.yellowpages.com`,
          confidence: 0.75,
          extractedAt: new Date(),
        });
      }
    }
  }

  // Alternative: simpler pattern for business listings
  if (leads.length === 0) {
    // Look for info-section patterns
    const infoPattern = /<div[^>]*class="[^"]*info-section[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/gi;
    let infoMatch: RegExpExecArray | null;
    
    while ((infoMatch = infoPattern.exec(html)) !== null) {
      const block = infoMatch[1];
      
      // Extract business name from h2 or strong
      const nameMatch = block.match(/<a[^>]*>.*?<span[^>]*>([^<]+)<\/span>/i) ||
                        block.match(/<h2[^>]*>([^<]+)</i);
      if (!nameMatch) continue;
      
      const name = cleanText(nameMatch[1]);
      const phoneMatch = block.match(/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/);
      
      if (name && name.length > 2 && !leads.some(l => l.name === name)) {
        leads.push({
          id: `yp:${name.replace(/\s/g, '_').toLowerCase()}`,
          name,
          phone: phoneMatch ? normalizePhone(phoneMatch[0]) : undefined,
          city: extractCity(location),
          state: extractState(location),
          source: 'Yellow Pages',
          sourceUrl: 'https://www.yellowpages.com',
          confidence: 0.65,
          extractedAt: new Date(),
        });
      }
    }
  }

  return leads.slice(0, 25);
}

// ============= Helpers =============

function formatLocation(location: string): string {
  return location.toLowerCase().replace(/,\s*/g, '-').replace(/\s+/g, '-');
}

function cleanText(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#\d+;/g, '')
    .replace(/\s+/g, ' ')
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

function parseLocality(locality: string): { city?: string; state?: string; zip?: string } {
  // Format: "City, ST 12345" or "City, ST"
  const match = locality.match(/^([^,]+),\s*([A-Z]{2})\s*(\d{5})?/);
  if (match) {
    return {
      city: match[1].trim(),
      state: match[2],
      zip: match[3],
    };
  }
  return {};
}

function extractCity(location: string): string {
  const parts = location.split(',').map(s => s.trim());
  return parts[0] || '';
}

function extractState(location: string): string {
  const match = location.match(/([A-Z]{2})/);
  return match ? match[1] : '';
}

export default scrapeYellowPages;
