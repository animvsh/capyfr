/**
 * Website Source - Scrape company websites for contacts and team info
 */

import type { Business, Person, Contacts } from '../../types.ts';
import { extractContactsFromPage, findTeamPages } from '../extraction/contact-finder.ts';

/**
 * Scrape a website for contact information and team members
 */
export async function scrapeWebsite(url: string): Promise<Array<Business | Person>> {
  const results: Array<Business | Person> = [];
  
  // Normalize URL
  if (!url.startsWith('http')) {
    url = `https://${url}`;
  }

  try {
    // First, get the main page
    const mainPage = await fetchPage(url);
    if (!mainPage) return [];

    // Extract company info
    const companyInfo = extractCompanyInfo(mainPage.html, url);
    if (companyInfo) {
      results.push(companyInfo);
    }

    // Find and extract contacts from main page
    const mainContacts = await extractContactsFromPage(url);
    
    // Look for team/about pages
    const teamPages = findTeamPages(mainPage.html, url);
    
    // Scrape team pages for people
    for (const teamUrl of teamPages.slice(0, 3)) {
      try {
        const teamPage = await fetchPage(teamUrl);
        if (teamPage) {
          const people = extractPeopleFromPage(teamPage.html, teamUrl);
          results.push(...people);
        }
      } catch {
        // Skip failed team pages
      }
    }

    // Add contacts to company if found
    if (results.length > 0 && mainContacts.emails.length > 0) {
      const company = results.find(r => 'website' in r) as Business | undefined;
      if (company) {
        company.email = mainContacts.emails[0];
        company.phone = mainContacts.phones[0];
      }
    }

    return results;
  } catch (error) {
    console.error('Website scraping error:', error);
    return [];
  }
}

/**
 * Fetch a page with proper headers
 */
async function fetchPage(url: string): Promise<{ html: string; finalUrl: string } | null> {
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
      },
      redirect: 'follow',
    });

    if (!response.ok) return null;

    const html = await response.text();
    return { html, finalUrl: response.url };
  } catch {
    return null;
  }
}

/**
 * Extract company information from homepage
 */
function extractCompanyInfo(html: string, url: string): Business | null {
  // Try JSON-LD first
  const jsonLdMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  
  for (const match of jsonLdMatches) {
    try {
      const data = JSON.parse(match[1]);
      const items = Array.isArray(data) ? data : [data];
      
      for (const item of items) {
        if (item['@type'] === 'Organization' || 
            item['@type'] === 'LocalBusiness' ||
            item['@type']?.includes('Business')) {
          return {
            id: `website:${new URL(url).hostname}`,
            name: item.name || new URL(url).hostname,
            email: item.email,
            phone: item.telephone,
            website: url,
            address: item.address?.streetAddress,
            city: item.address?.addressLocality,
            state: item.address?.addressRegion,
            zip: item.address?.postalCode,
            source: 'Website',
            sourceUrl: url,
            confidence: 0.85,
            extractedAt: new Date(),
            rawData: {
              description: item.description,
              foundingDate: item.foundingDate,
            },
          };
        }
      }
    } catch {
      // Invalid JSON
    }
  }

  // Fallback: extract from meta tags and content
  const titleMatch = html.match(/<title>([^<]+)</i);
  const descMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)/i);
  const ogNameMatch = html.match(/<meta[^>]*property=["']og:site_name["'][^>]*content=["']([^"']+)/i);
  
  const name = ogNameMatch?.[1] || 
               titleMatch?.[1]?.split(/\s*[-|]\s*/)[0]?.trim() ||
               new URL(url).hostname.replace(/^www\./, '');

  // Extract contact info from page
  const emailPattern = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const phonePattern = /\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
  
  const emails = html.match(emailPattern) || [];
  const phones = html.match(phonePattern) || [];
  
  // Filter out common false positives
  const validEmails = emails.filter(e => 
    !e.includes('example.com') &&
    !e.includes('domain.com') &&
    !e.startsWith('no-reply') &&
    !e.startsWith('noreply')
  );

  return {
    id: `website:${new URL(url).hostname}`,
    name,
    email: validEmails[0],
    phone: phones[0] ? normalizePhone(phones[0]) : undefined,
    website: url,
    source: 'Website',
    sourceUrl: url,
    confidence: 0.7,
    extractedAt: new Date(),
    rawData: {
      description: descMatch?.[1],
    },
  };
}

/**
 * Extract people from team/about page
 */
function extractPeopleFromPage(html: string, url: string): Person[] {
  const people: Person[] = [];

  // Try JSON-LD first
  const jsonLdMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  
  for (const match of jsonLdMatches) {
    try {
      const data = JSON.parse(match[1]);
      const items = Array.isArray(data) ? data : [data];
      
      for (const item of items) {
        if (item['@type'] === 'Person') {
          people.push({
            id: `website:person:${(item.name || '').replace(/\s/g, '_')}`,
            name: item.name,
            title: item.jobTitle,
            email: item.email,
            linkedinUrl: item.sameAs?.find((s: string) => s.includes('linkedin')),
            twitterUrl: item.sameAs?.find((s: string) => s.includes('twitter')),
            bio: item.description,
            confidence: 0.8,
            source: 'Website',
            extractedAt: new Date(),
          });
        }
      }
    } catch {
      // Invalid JSON
    }
  }

  // Common team page patterns
  const teamPatterns = [
    // Pattern: <div class="team-member">...<h3>Name</h3>...<p>Title</p>...</div>
    /<(?:div|article)[^>]*class="[^"]*(?:team-member|employee|staff|person)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|article)>/gi,
    // Pattern: <li class="team">...</li>
    /<li[^>]*class="[^"]*(?:team|member|staff)[^"]*"[^>]*>([\s\S]*?)<\/li>/gi,
  ];

  for (const pattern of teamPatterns) {
    let match;
    while ((match = pattern.exec(html)) !== null) {
      const block = match[1];
      
      // Extract name from h2, h3, h4, or strong
      const nameMatch = block.match(/<(?:h[2-4]|strong)[^>]*>([^<]+)</i);
      if (!nameMatch) continue;
      
      const name = cleanText(nameMatch[1]);
      if (name.length < 3 || name.length > 60) continue;
      
      // Extract title
      const titleMatch = block.match(/<(?:p|span|div)[^>]*class="[^"]*(?:title|role|position)[^"]*"[^>]*>([^<]+)</i) ||
                         block.match(/<(?:p|span)[^>]*>([^<]+(?:CEO|CTO|CFO|Founder|Director|Manager|Engineer|Designer)[^<]*)</i);
      
      // Extract LinkedIn
      const linkedinMatch = block.match(/href="([^"]*linkedin\.com\/in\/[^"]+)"/i);
      
      // Extract email from mailto
      const emailMatch = block.match(/href="mailto:([^"]+)"/i);
      
      const person: Person = {
        id: `website:person:${name.replace(/\s/g, '_').toLowerCase()}`,
        name,
        title: titleMatch ? cleanText(titleMatch[1]) : undefined,
        email: emailMatch?.[1],
        linkedinUrl: linkedinMatch?.[1],
        confidence: 0.75,
        source: 'Website',
        extractedAt: new Date(),
      };
      
      // Avoid duplicates
      if (!people.some(p => p.name === person.name)) {
        people.push(person);
      }
    }
  }

  return people.slice(0, 20);
}

// ============= Helpers =============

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

export default scrapeWebsite;
