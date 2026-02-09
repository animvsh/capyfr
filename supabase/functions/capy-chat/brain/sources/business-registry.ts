/**
 * Business Registry Source - Search state SOS websites for LLC/Corp filings
 * Extracts owner names, registered agents, filing dates
 */

import type { Filing } from '../../types.ts';

// State Secretary of State URLs (limited to major states for now)
const STATE_REGISTRIES: Record<string, { 
  searchUrl: string | ((name: string) => string);
  type: 'scrape' | 'api';
}> = {
  CA: {
    searchUrl: (name: string) => 
      `https://bizfileonline.sos.ca.gov/search/business?business_name=${encodeURIComponent(name)}`,
    type: 'scrape',
  },
  TX: {
    searchUrl: (name: string) =>
      `https://mycpa.cpa.state.tx.us/coa/coaSearchBtn.do?searchString=${encodeURIComponent(name)}`,
    type: 'scrape',
  },
  FL: {
    searchUrl: (name: string) =>
      `https://search.sunbiz.org/Inquiry/CorporationSearch/ByName?InquiryType=EntityName&SearchTerm=${encodeURIComponent(name)}`,
    type: 'scrape',
  },
  NY: {
    searchUrl: (name: string) =>
      `https://apps.dos.ny.gov/publicInquiry/EntitySearch.do?name=${encodeURIComponent(name)}`,
    type: 'scrape',
  },
  DE: {
    searchUrl: (name: string) =>
      `https://icis.corp.delaware.gov/ecorp/entitysearch/namesearch.aspx?EntityName=${encodeURIComponent(name)}`,
    type: 'scrape',
  },
  NV: {
    searchUrl: (name: string) =>
      `https://esos.nv.gov/EntitySearch/OnlineEntitySearch?SearchType=EntityName&EntityName=${encodeURIComponent(name)}`,
    type: 'scrape',
  },
  WA: {
    searchUrl: (name: string) =>
      `https://ccfs.sos.wa.gov/#/BusinessSearch?BusinessName=${encodeURIComponent(name)}`,
    type: 'scrape',
  },
};

/**
 * Search state business registry
 */
export async function searchStateRegistry(state: string, businessName: string): Promise<Filing[]> {
  const registry = STATE_REGISTRIES[state.toUpperCase()];
  
  if (!registry) {
    // Try general web search for business filings
    return searchViaWeb(state, businessName);
  }

  const searchUrl = typeof registry.searchUrl === 'function'
    ? registry.searchUrl(businessName)
    : registry.searchUrl;

  try {
    const response = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });

    if (!response.ok) {
      console.warn(`Registry search returned ${response.status}`);
      return searchViaWeb(state, businessName);
    }

    const html = await response.text();
    return parseRegistryHtml(html, state, businessName);
  } catch (error) {
    console.error(`Registry search error for ${state}:`, error);
    return searchViaWeb(state, businessName);
  }
}

/**
 * Parse registry search results
 */
function parseRegistryHtml(html: string, state: string, searchName: string): Filing[] {
  const filings: Filing[] = [];

  // Try to find JSON-LD or structured data first
  const jsonLdMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  
  for (const match of jsonLdMatches) {
    try {
      const data = JSON.parse(match[1]);
      if (data['@type'] === 'Organization' || data['@type'] === 'Corporation') {
        filings.push({
          businessName: data.name || searchName,
          entityType: data['@type'],
          status: data.status || 'Unknown',
          state,
          source: 'State Registry',
        });
      }
    } catch {
      // Invalid JSON
    }
  }

  // Common patterns in registry results
  const patterns = {
    // Entity name patterns
    entityName: [
      /class="[^"]*entity-name[^"]*"[^>]*>([^<]+)</gi,
      /data-entity-name="([^"]+)"/gi,
      /<td[^>]*>([^<]*LLC[^<]*|[^<]*INC[^<]*|[^<]*CORP[^<]*)<\/td>/gi,
    ],
    // Status patterns
    status: [
      /status[:\s]*([^<,\n]+)/gi,
      /class="[^"]*status[^"]*"[^>]*>([^<]+)</gi,
    ],
    // Filing date patterns
    filingDate: [
      /filed?[:\s]*(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})/gi,
      /formation[:\s]*(\d{1,2}\/\d{1,2}\/\d{4})/gi,
    ],
    // Agent patterns
    agent: [
      /agent[:\s]*([^<\n]+)/gi,
      /registered\s+agent[:\s]*([^<\n]+)/gi,
    ],
    // Owner/Principal patterns
    owner: [
      /(?:principal|member|owner|organizer)[:\s]*([^<\n,]+)/gi,
      /(?:managing\s+member)[:\s]*([^<\n,]+)/gi,
    ],
  };

  // Extract entities
  for (const pattern of patterns.entityName) {
    let match;
    while ((match = pattern.exec(html)) !== null) {
      const name = cleanText(match[1]);
      if (name.length > 3 && !filings.some(f => f.businessName === name)) {
        filings.push({
          businessName: name,
          entityType: detectEntityType(name),
          status: 'Active', // Default, we'll try to update
          state,
          source: 'State Registry',
        });
      }
    }
  }

  // If no results from patterns, try table parsing
  if (filings.length === 0) {
    const tablePattern = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let match;
    
    while ((match = tablePattern.exec(html)) !== null) {
      const row = match[1];
      const cells = row.match(/<td[^>]*>([^<]*)<\/td>/gi) || [];
      
      if (cells.length >= 2 && cells[0]) {
        const name = cleanText(cells[0].replace(/<[^>]+>/g, ''));
        if (name.length > 5 && (
          name.toLowerCase().includes(searchName.toLowerCase()) ||
          searchName.toLowerCase().includes(name.toLowerCase().split(/\s+/)[0])
        )) {
          const status = cells.length > 1 ? cleanText(cells[1].replace(/<[^>]+>/g, '')) : 'Unknown';
          filings.push({
            businessName: name,
            entityType: detectEntityType(name),
            status: status || 'Unknown',
            state,
            source: 'State Registry',
          });
        }
      }
    }
  }

  // Try to extract agent and owner info for each filing
  for (const filing of filings) {
    // Look for agent
    for (const pattern of patterns.agent) {
      const match = pattern.exec(html);
      if (match) {
        filing.registeredAgent = cleanText(match[1]);
        break;
      }
    }

    // Look for owners
    const owners: string[] = [];
    for (const pattern of patterns.owner) {
      let match;
      while ((match = pattern.exec(html)) !== null) {
        const owner = cleanText(match[1]);
        if (owner.length > 2 && !owners.includes(owner)) {
          owners.push(owner);
        }
      }
    }
    if (owners.length > 0) {
      filing.ownerNames = owners;
    }

    // Look for filing date
    for (const pattern of patterns.filingDate) {
      const match = pattern.exec(html);
      if (match) {
        try {
          filing.filingDate = new Date(match[1]);
        } catch {
          // Invalid date
        }
        break;
      }
    }
  }

  return filings.slice(0, 10);
}

/**
 * Fallback: Search via web for business registry info
 */
async function searchViaWeb(state: string, businessName: string): Promise<Filing[]> {
  const serperKey = Deno.env.get('SERPER_API_KEY');
  if (!serperKey) return [];

  try {
    const response = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'X-API-KEY': serperKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        q: `"${businessName}" ${state} LLC OR corp secretary of state filing`,
        num: 10,
      }),
    });

    if (!response.ok) return [];

    const data = await response.json();
    const organic = data.organic || [];
    const filings: Filing[] = [];

    for (const result of organic) {
      const title = result.title as string || '';
      const snippet = result.snippet as string || '';
      
      // Check if this looks like a registry result
      if (
        title.toLowerCase().includes(businessName.toLowerCase()) ||
        snippet.toLowerCase().includes(businessName.toLowerCase())
      ) {
        // Try to extract status
        const statusMatch = snippet.match(/status[:\s]*(\w+)/i);
        const dateMatch = snippet.match(/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})/);
        
        filings.push({
          businessName: extractBusinessName(title, businessName) || businessName,
          entityType: detectEntityType(title + snippet),
          status: statusMatch?.[1] || 'Unknown',
          filingDate: dateMatch ? new Date(dateMatch[1]) : undefined,
          state,
          source: 'Web Search',
        });
      }
    }

    return filings;
  } catch (error) {
    console.error('Web search error:', error);
    return [];
  }
}

// ============= Helpers =============

function cleanText(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectEntityType(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('llc') || lower.includes('limited liability')) return 'LLC';
  if (lower.includes('inc') || lower.includes('incorporated')) return 'Corporation';
  if (lower.includes('corp')) return 'Corporation';
  if (lower.includes('lp') || lower.includes('limited partnership')) return 'LP';
  if (lower.includes('llp')) return 'LLP';
  if (lower.includes('pc') || lower.includes('professional')) return 'Professional Corp';
  return 'Unknown';
}

function extractBusinessName(title: string, searchName: string): string | null {
  // Try to extract business name from title
  const parts = title.split(/\s*[-|]\s*/);
  for (const part of parts) {
    if (part.toLowerCase().includes(searchName.toLowerCase().split(/\s+/)[0])) {
      return part.trim();
    }
  }
  return null;
}

export default searchStateRegistry;
