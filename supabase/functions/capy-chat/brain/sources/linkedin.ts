/**
 * LinkedIn Source - Search people and companies via LinkedIn AI Search (Clado)
 */

import type { Person, Business } from '../../types.ts';

const CLADO_API_KEY = Deno.env.get('CLADO_API_KEY');
const CLADO_BASE_URL = Deno.env.get('CLADO_BASE_URL') || 'https://api.clado.io';

interface CladoSearchResult {
  id: string;
  type: 'person' | 'company';
  name: string;
  title?: string;
  company?: string;
  headline?: string;
  location?: string;
  profileUrl?: string;
  email?: string;
  phone?: string;
  connections?: number;
  about?: string;
  experience?: Array<{
    title: string;
    company: string;
    duration: string;
  }>;
}

/**
 * Search LinkedIn for people/companies
 */
export async function searchLinkedIn(query: string): Promise<Array<Person | Business>> {
  if (!CLADO_API_KEY) {
    console.warn('No CLADO_API_KEY, LinkedIn search unavailable');
    return [];
  }

  try {
    const response = await fetch(`${CLADO_BASE_URL}/v1/search`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${CLADO_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query,
        type: 'people', // or 'companies'
        limit: 25,
        includeEmails: true,
      }),
    });

    if (!response.ok) {
      throw new Error(`Clado API error: ${response.status}`);
    }

    const data = await response.json();
    const results: CladoSearchResult[] = data.results || [];

    return results.map(result => {
      if (result.type === 'person') {
        return {
          id: `linkedin:${result.id}`,
          name: result.name,
          title: result.title || result.headline?.split(' at ')?.[0],
          company: result.company || result.headline?.split(' at ')?.[1],
          email: result.email,
          phone: result.phone,
          linkedinUrl: result.profileUrl,
          bio: result.about,
          confidence: result.email ? 0.9 : 0.7,
          source: 'LinkedIn',
          extractedAt: new Date(),
        } as Person;
      } else {
        return {
          id: `linkedin:${result.id}`,
          name: result.name,
          website: result.profileUrl,
          source: 'LinkedIn',
          sourceUrl: result.profileUrl,
          confidence: 0.8,
          extractedAt: new Date(),
        } as Business;
      }
    });
  } catch (error) {
    console.error('LinkedIn search error:', error);
    return searchViaWebScraping(query);
  }
}

/**
 * Fallback: Search LinkedIn via Google (limited results)
 */
async function searchViaWebScraping(query: string): Promise<Person[]> {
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
        q: `${query} site:linkedin.com/in`,
        num: 20,
      }),
    });

    if (!response.ok) return [];

    const data = await response.json();
    const organic = data.organic || [];

    return organic.map((result: Record<string, unknown>, idx: number) => {
      const title = result.title as string || '';
      const link = result.link as string || '';
      const snippet = result.snippet as string || '';

      // Parse LinkedIn title format: "Name - Title - Company | LinkedIn"
      const nameParts = title.split(' - ');
      const name = nameParts[0]?.replace(' | LinkedIn', '').trim() || '';
      const titleRole = nameParts[1]?.trim();
      const company = nameParts[2]?.replace(' | LinkedIn', '').trim();

      return {
        id: `linkedin:google:${idx}:${name.replace(/\s/g, '_')}`,
        name,
        title: titleRole,
        company,
        linkedinUrl: link,
        bio: snippet,
        confidence: 0.6,
        source: 'LinkedIn',
        extractedAt: new Date(),
      } as Person;
    }).filter((p: Person) => p.name && p.name.length > 2);
  } catch (error) {
    console.error('LinkedIn web search error:', error);
    return [];
  }
}

export default searchLinkedIn;
