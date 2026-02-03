/**
 * LinkedIn Source - Search people and companies via LinkedIn AI Search (Clado)
 */

import type { Person, Business } from '../../types.ts';

// Clado public search API (no key required)
const CLADO_SEARCH_URL = 'https://search.clado.ai/api/search';

interface CladoResult {
  id?: string;
  name?: string;
  title?: string;
  company?: string;
  headline?: string;
  location?: string;
  linkedin_url?: string;
  profileUrl?: string;
  email?: string;
  phone?: string;
  summary?: string;
  description?: string;
}

/**
 * Search LinkedIn for people/companies via Clado
 */
export async function searchLinkedIn(query: string): Promise<Array<Person | Business>> {
  console.log(`[CladoAgent] searchLinkedIn called with query: "${query}"`);
  
  try {
    // Build the search URL
    const url = `${CLADO_SEARCH_URL}?query=${encodeURIComponent(query)}`;
    console.log(`[CladoAgent] Fetching: ${url}`);
    
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
    });

    console.log(`[CladoAgent] Response status: ${response.status}`);

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`[CladoAgent] API error: ${response.status} - ${errorText}`);
      throw new Error(`Clado API error: ${response.status}`);
    }

    const data = await response.json();
    console.log(`[CladoAgent] Raw response:`, JSON.stringify(data).slice(0, 500));
    
    // Clado returns results in different structures - handle both
    const results: CladoResult[] = data.results || data.data || data.items || [];
    
    // Also check if data itself is an array
    const resultsArray = Array.isArray(data) ? data : results;
    
    console.log(`[CladoAgent] Found ${resultsArray.length} results`);

    if (resultsArray.length === 0) {
      console.log(`[CladoAgent] No results, falling back to web scraping`);
      return searchViaWebScraping(query);
    }

    return resultsArray.map((result: CladoResult, idx: number) => {
      const name = result.name || 'Unknown';
      const title = result.title || result.headline?.split(' at ')?.[0];
      const company = result.company || result.headline?.split(' at ')?.[1];
      const linkedinUrl = result.linkedin_url || result.profileUrl;
      const bio = result.summary || result.description;
      
      return {
        id: `linkedin:clado:${result.id || idx}:${name.replace(/\s/g, '_')}`,
        name,
        title,
        company,
        email: result.email,
        phone: result.phone,
        linkedinUrl,
        bio,
        confidence: result.email ? 0.9 : 0.7,
        source: 'LinkedIn',
        extractedAt: new Date(),
      } as Person;
    });
  } catch (error) {
    console.error('[CladoAgent] LinkedIn search error:', error);
    return searchViaWebScraping(query);
  }
}

/**
 * Fallback: Search LinkedIn via Google or Gemini
 */
async function searchViaWebScraping(query: string): Promise<Person[]> {
  console.log('[CladoAgent] Fallback: trying Serper/Gemini for query:', query);
  
  const serperKey = Deno.env.get('SERPER_API_KEY');
  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  
  // Try Serper first
  if (serperKey) {
    try {
      console.log('[CladoAgent] Trying Serper...');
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

      if (response.ok) {
        const data = await response.json();
        const organic = data.organic || [];
        
        if (organic.length > 0) {
          console.log('[CladoAgent] Serper returned', organic.length, 'results');
          return organic.map((result: Record<string, unknown>, idx: number) => {
            const title = result.title as string || '';
            const link = result.link as string || '';
            const snippet = result.snippet as string || '';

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
        }
      }
    } catch (error) {
      console.error('[CladoAgent] Serper error:', error);
    }
  }

  // Fallback to Gemini
  if (geminiKey) {
    console.log('[CladoAgent] Trying Gemini...');
    return searchViaGemini(query, geminiKey);
  }

  console.log('[CladoAgent] No search API available for fallback');
  return [];
}

/**
 * Search for people using Gemini AI
 */
async function searchViaGemini(query: string, geminiKey: string): Promise<Person[]> {
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiKey}`;
    
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [{
            text: `You are a B2B lead research assistant. Find real people matching this query: "${query}"

Return a JSON array with these fields for each person:
- name: Full name
- title: Job title
- company: Company name
- email: Email if you can find or infer it (optional)
- linkedin_url: LinkedIn profile URL (optional)
- location: City, State (optional)

Find 10-20 real people who match the query. These should be actual professionals you have knowledge about.
Return ONLY a valid JSON array, no other text. Example:
[{"name": "John Smith", "title": "CTO", "company": "TechCorp", "location": "San Francisco, CA"}]`,
          }],
        }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 2000,
        },
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      console.error('[CladoAgent] Gemini API error:', response.status, error);
      return [];
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    console.log('[CladoAgent] Gemini response:', text.slice(0, 500));

    // Parse JSON from response
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      console.error('[CladoAgent] No JSON array found in Gemini response');
      return [];
    }

    const results = JSON.parse(jsonMatch[0]);
    console.log('[CladoAgent] Gemini found', results.length, 'people');

    return results.map((item: Record<string, unknown>, idx: number) => {
      const name = (item.name as string) || '';
      return {
        id: `linkedin:gemini:${idx}:${name.replace(/\s/g, '_')}`,
        name,
        title: item.title as string,
        company: item.company as string,
        email: item.email as string,
        phone: item.phone as string,
        linkedinUrl: item.linkedin_url as string,
        bio: item.location as string,
        confidence: 0.7,
        source: 'LinkedIn',
        extractedAt: new Date(),
      } as Person;
    }).filter((p: Person) => p.name && p.name.length > 2);
  } catch (error) {
    console.error('[CladoAgent] Gemini search error:', error);
    return [];
  }
}

export default searchLinkedIn;
