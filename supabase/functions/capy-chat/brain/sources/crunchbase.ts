/**
 * Crunchbase Source - Search startups, founders, and funding info
 */

import type { Person, Business } from '../../types.ts';

const CRUNCHBASE_API_KEY = Deno.env.get('CRUNCHBASE_API_KEY');

interface CrunchbaseOrg {
  uuid: string;
  properties: {
    identifier: { value: string; permalink: string };
    short_description?: string;
    founded_on?: { value: string };
    num_employees_enum?: string;
    revenue_range?: string;
    website_url?: string;
    linkedin_url?: string;
    twitter_url?: string;
    facebook_url?: string;
    total_funding_usd?: number;
    last_funding_type?: string;
    categories?: Array<{ value: string }>;
    location_identifiers?: Array<{ value: string }>;
  };
  cards?: {
    founders?: Array<{
      uuid: string;
      properties: {
        identifier: { value: string };
        title?: string;
        linkedin_url?: string;
        twitter_url?: string;
      };
    }>;
  };
}

/**
 * Search Crunchbase for companies and founders
 */
export async function searchCrunchbase(query: string): Promise<Array<Business | Person>> {
  if (CRUNCHBASE_API_KEY) {
    return searchViaApi(query);
  }
  return searchViaScraping(query);
}

/**
 * Search using Crunchbase API
 */
async function searchViaApi(query: string): Promise<Array<Business | Person>> {
  const url = new URL('https://api.crunchbase.com/api/v4/autocompletes');
  url.searchParams.set('query', query);
  url.searchParams.set('collection_ids', 'organizations,people');
  url.searchParams.set('limit', '25');

  try {
    const response = await fetch(url.toString(), {
      headers: {
        'X-cb-user-key': CRUNCHBASE_API_KEY!,
      },
    });

    if (!response.ok) {
      throw new Error(`Crunchbase API error: ${response.status}`);
    }

    const data = await response.json();
    const entities = data.entities || [];
    const results: Array<Business | Person> = [];

    for (const entity of entities) {
      const props = entity.identifier || {};
      
      if (entity.facet_ids?.includes('organization')) {
        // Fetch full org details
        const orgDetails = await getOrgDetails(props.permalink);
        if (orgDetails) {
          const org = orgDetails.properties;
          
          // Add company
          results.push({
            id: `crunchbase:${orgDetails.uuid}`,
            name: org.identifier.value,
            website: org.website_url,
            categories: org.categories?.map(c => c.value),
            source: 'Crunchbase',
            sourceUrl: `https://www.crunchbase.com/organization/${org.identifier.permalink}`,
            confidence: 0.9,
            extractedAt: new Date(),
            rawData: {
              founded: org.founded_on?.value,
              employees: org.num_employees_enum,
              funding: org.total_funding_usd,
              lastRound: org.last_funding_type,
            },
          } as Business);
          
          // Add founders
          for (const founder of orgDetails.cards?.founders || []) {
            results.push({
              id: `crunchbase:${founder.uuid}`,
              name: founder.properties.identifier.value,
              title: founder.properties.title || 'Founder',
              company: org.identifier.value,
              linkedinUrl: founder.properties.linkedin_url,
              twitterUrl: founder.properties.twitter_url,
              confidence: 0.85,
              source: 'Crunchbase',
              extractedAt: new Date(),
            } as Person);
          }
        }
      } else if (entity.facet_ids?.includes('person')) {
        results.push({
          id: `crunchbase:person:${props.permalink}`,
          name: props.value,
          source: 'Crunchbase',
          confidence: 0.75,
          extractedAt: new Date(),
        } as Person);
      }
    }

    return results;
  } catch (error) {
    console.error('Crunchbase API error:', error);
    return searchViaScraping(query);
  }
}

/**
 * Get detailed organization info
 */
async function getOrgDetails(permalink: string): Promise<CrunchbaseOrg | null> {
  const url = new URL(`https://api.crunchbase.com/api/v4/entities/organizations/${permalink}`);
  url.searchParams.set('card_ids', 'founders');
  url.searchParams.set('field_ids', 'identifier,short_description,founded_on,num_employees_enum,website_url,linkedin_url,twitter_url,total_funding_usd,last_funding_type,categories,location_identifiers');

  try {
    const response = await fetch(url.toString(), {
      headers: {
        'X-cb-user-key': CRUNCHBASE_API_KEY!,
      },
    });

    if (!response.ok) return null;

    const data = await response.json();
    return data as CrunchbaseOrg;
  } catch {
    return null;
  }
}

/**
 * Fallback: Search via web scraping
 */
async function searchViaScraping(query: string): Promise<Array<Business | Person>> {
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
        q: `${query} site:crunchbase.com/organization OR site:crunchbase.com/person`,
        num: 20,
      }),
    });

    if (!response.ok) return [];

    const data = await response.json();
    const organic = data.organic || [];
    const results: Array<Business | Person> = [];

    for (const result of organic) {
      const link = result.link as string || '';
      const title = result.title as string || '';
      const snippet = result.snippet as string || '';

      if (link.includes('/organization/')) {
        // Company
        const name = title.split(' - ')[0]?.replace(' | Crunchbase', '').trim();
        if (name) {
          results.push({
            id: `crunchbase:${link.split('/organization/')[1]?.split('/')[0]}`,
            name,
            source: 'Crunchbase',
            sourceUrl: link,
            confidence: 0.7,
            extractedAt: new Date(),
            rawData: { snippet },
          } as Business);
        }
      } else if (link.includes('/person/')) {
        // Person
        const name = title.split(' - ')[0]?.replace(' | Crunchbase', '').trim();
        const titleMatch = snippet.match(/(?:is|was)\s+(?:the\s+)?([^.]+)/i);
        
        if (name) {
          results.push({
            id: `crunchbase:${link.split('/person/')[1]?.split('/')[0]}`,
            name,
            title: titleMatch?.[1]?.trim(),
            source: 'Crunchbase',
            confidence: 0.65,
            extractedAt: new Date(),
          } as Person);
        }
      }
    }

    return results;
  } catch (error) {
    console.error('Crunchbase scraping error:', error);
    return [];
  }
}

export default searchCrunchbase;
