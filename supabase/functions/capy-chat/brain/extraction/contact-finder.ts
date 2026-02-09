/**
 * Contact Finder - Extract contacts from web pages
 */

import type { Contacts, Business, Person } from '../../types.ts';

/**
 * Extract all contacts from a page URL
 */
export async function extractContactsFromPage(url: string): Promise<Contacts> {
  const contacts: Contacts = {
    emails: [],
    phones: [],
    linkedinUrls: [],
    twitterUrls: [],
    facebookUrls: [],
    teamPageUrls: [],
  };

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });

    if (!response.ok) return contacts;

    const html = await response.text();
    
    // Extract emails
    contacts.emails = extractEmails(html);
    
    // Extract phones
    contacts.phones = extractPhones(html);
    
    // Extract social links
    contacts.linkedinUrls = extractSocialLinks(html, 'linkedin.com');
    contacts.twitterUrls = extractSocialLinks(html, 'twitter.com', 'x.com');
    contacts.facebookUrls = extractSocialLinks(html, 'facebook.com');
    
    // Find team pages
    contacts.teamPageUrls = findTeamPages(html, url);

    return contacts;
  } catch (error) {
    console.error('Contact extraction error:', error);
    return contacts;
  }
}

/**
 * Extract email addresses from HTML
 */
export function extractEmails(html: string): string[] {
  const emails = new Set<string>();
  
  // Standard email pattern
  const emailPattern = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  
  // From text - use mutable array
  const textEmails: string[] = html.match(emailPattern) || [];
  
  // From mailto: links
  const mailtoPattern = /mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi;
  let match;
  while ((match = mailtoPattern.exec(html)) !== null) {
    textEmails.push(match[1]);
  }
  
  // Filter and dedupe
  for (const email of textEmails) {
    const lower = email.toLowerCase();
    
    // Skip common false positives
    if (
      lower.includes('example.com') ||
      lower.includes('domain.com') ||
      lower.includes('email.com') ||
      lower.includes('yourcompany.com') ||
      lower.includes('company.com') ||
      lower.includes('placeholder') ||
      lower.startsWith('no-reply') ||
      lower.startsWith('noreply') ||
      lower.startsWith('donotreply') ||
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.gif') ||
      lower.length > 100
    ) continue;
    
    emails.add(lower);
  }
  
  return Array.from(emails);
}

/**
 * Extract phone numbers from HTML
 */
export function extractPhones(html: string): string[] {
  const phones = new Set<string>();
  
  // Common phone patterns
  const patterns = [
    /tel:([+0-9()\s-]+)/gi,
    /\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g,
    /\+1[-.\s]?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g,
  ];
  
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(html)) !== null) {
      const phone = match[1] || match[0];
      const digits = phone.replace(/\D/g, '');
      
      // Valid US phone: 10 or 11 digits
      if (digits.length === 10 || (digits.length === 11 && digits[0] === '1')) {
        phones.add(normalizePhone(phone));
      }
    }
  }
  
  return Array.from(phones);
}

/**
 * Extract social media links
 */
export function extractSocialLinks(html: string, ...domains: string[]): string[] {
  const links = new Set<string>();
  
  const domainPattern = domains.map(d => d.replace('.', '\\.')).join('|');
  const pattern = new RegExp(`href=["'](https?://(?:www\\.)?(?:${domainPattern})/[^"'\\s]+)["']`, 'gi');
  
  let match;
  while ((match = pattern.exec(html)) !== null) {
    let url = match[1];
    
    // Clean up URL
    url = url.split('?')[0].split('#')[0];
    
    // Skip share/intent links
    if (
      url.includes('/share') ||
      url.includes('/intent') ||
      url.includes('/sharer') ||
      url.includes('/widgets')
    ) continue;
    
    links.add(url);
  }
  
  return Array.from(links);
}

/**
 * Find team/about pages on a website
 */
export function findTeamPages(html: string, baseUrl: string): string[] {
  const teamPages = new Set<string>();
  const base = new URL(baseUrl);
  
  // Patterns for team pages
  const teamPatterns = [
    /\/team\/?/i,
    /\/about-us\/?/i,
    /\/about\/?/i,
    /\/our-team\/?/i,
    /\/leadership\/?/i,
    /\/staff\/?/i,
    /\/people\/?/i,
    /\/meet-the-team\/?/i,
    /\/who-we-are\/?/i,
    /\/company\/?/i,
  ];
  
  // Find links
  const linkPattern = /href=["']([^"']+)["']/gi;
  let match;
  
  while ((match = linkPattern.exec(html)) !== null) {
    let href = match[1];
    
    // Skip external links, anchors, js
    if (
      href.startsWith('#') ||
      href.startsWith('javascript:') ||
      href.startsWith('mailto:') ||
      href.startsWith('tel:')
    ) continue;
    
    // Check if it matches team patterns
    for (const pattern of teamPatterns) {
      if (pattern.test(href)) {
        // Resolve relative URLs
        try {
          const fullUrl = new URL(href, base).toString();
          // Only add if same domain
          if (new URL(fullUrl).hostname === base.hostname) {
            teamPages.add(fullUrl);
          }
        } catch {
          // Invalid URL
        }
        break;
      }
    }
  }
  
  return Array.from(teamPages).slice(0, 5);
}

/**
 * Find owner/principal from business info
 */
export async function findOwnerFromBusiness(business: Business): Promise<Person | null> {
  const sources: Person[] = [];
  
  // 1. Try to find on company website
  if (business.website) {
    try {
      const contacts = await extractContactsFromPage(business.website);
      
      // Look for team pages
      for (const teamUrl of contacts.teamPageUrls.slice(0, 2)) {
        const owner = await extractOwnerFromTeamPage(teamUrl, business.name);
        if (owner) sources.push(owner);
      }
    } catch {
      // Skip website errors
    }
  }
  
  // 2. Search for "[Business Name] owner" on web
  const serperKey = Deno.env.get('SERPER_API_KEY');
  if (serperKey && sources.length === 0) {
    try {
      const response = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: {
          'X-API-KEY': serperKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          q: `"${business.name}" owner OR founder site:linkedin.com/in`,
          num: 5,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const organic = data.organic || [];
        
        for (const result of organic) {
          const name = extractPersonName(result.title);
          if (name) {
            sources.push({
              id: `search:${name.replace(/\s/g, '_')}`,
              name,
              company: business.name,
              linkedinUrl: result.link,
              confidence: 0.6,
              source: 'Web Search',
              extractedAt: new Date(),
            });
            break;
          }
        }
      }
    } catch {
      // Skip search errors
    }
  }
  
  // Return best match
  if (sources.length === 0) return null;
  return sources.sort((a, b) => b.confidence - a.confidence)[0];
}

/**
 * Extract owner/founder from team page
 */
async function extractOwnerFromTeamPage(url: string, companyName: string): Promise<Person | null> {
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
      },
    });

    if (!response.ok) return null;

    const html = await response.text();
    
    // Look for owner/founder/CEO patterns
    const ownerPatterns = [
      /(?:founder|co-founder|owner|ceo|president|principal)[:\s]*([A-Z][a-z]+\s+[A-Z][a-z]+)/gi,
      /<(?:h[2-4]|strong)[^>]*>([^<]+)<\/(?:h[2-4]|strong)>[^<]*(?:founder|owner|ceo)/gi,
    ];
    
    for (const pattern of ownerPatterns) {
      const match = pattern.exec(html);
      if (match) {
        const name = match[1].trim();
        if (name.length > 3 && name.length < 50) {
          return {
            id: `team:${name.replace(/\s/g, '_')}`,
            name,
            title: 'Owner/Founder',
            company: companyName,
            confidence: 0.75,
            source: url,
            extractedAt: new Date(),
          };
        }
      }
    }
    
    return null;
  } catch {
    return null;
  }
}

/**
 * Extract person name from LinkedIn title
 */
function extractPersonName(title: string): string | null {
  // LinkedIn format: "Name - Title - Company | LinkedIn"
  const parts = title.split(' - ');
  if (parts.length > 0) {
    const name = parts[0].replace(' | LinkedIn', '').trim();
    if (name.length > 3 && name.length < 50 && /^[A-Z][a-z]+/.test(name)) {
      return name;
    }
  }
  return null;
}

/**
 * Normalize phone number
 */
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

export default {
  extractContactsFromPage,
  extractEmails,
  extractPhones,
  extractSocialLinks,
  findTeamPages,
  findOwnerFromBusiness,
};
