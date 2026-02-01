/**
 * Web Search Source - General web search for finding leads
 * Uses Brave Search API or Serper as fallback
 */

import type { Business, Person } from '../../types.ts';

const BRAVE_API_KEY = Deno.env.get('BRAVE_API_KEY');
const SERPER_API_KEY = Deno.env.get('SERPER_API_KEY');
const PERPLEXITY_API_KEY = Deno.env.get('PERPLEXITY_API_KEY');
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY');

interface SearchResult {
  title: string;
  url: string;
  description: string;
  type: 'business' | 'person' | 'unknown';
}

/**
 * Perform a web search and extract leads
 */
export async function webSearch(query: string): Promise<Array<Business | Person>> {
  console.log('[web_search] Starting search for:', query);
  console.log('[web_search] API keys available:', {
    brave: !!BRAVE_API_KEY,
    serper: !!SERPER_API_KEY,
    perplexity: !!PERPLEXITY_API_KEY,
    gemini: !!GEMINI_API_KEY,
  });
  
  let results: SearchResult[] = [];
  
  if (BRAVE_API_KEY) {
    results = await searchBrave(query);
    return processSearchResults(results, query);
  } 
  
  if (SERPER_API_KEY) {
    results = await searchSerper(query);
    return processSearchResults(results, query);
  } 
  
  if (PERPLEXITY_API_KEY) {
    console.log('[web_search] Using Perplexity');
    const pplxResults = await searchPerplexity(query);
    if (pplxResults.length > 0) return pplxResults;
  }
  
  if (GEMINI_API_KEY) {
    console.log('[web_search] Using Gemini');
    return await searchGemini(query);
  }
  
  console.warn('[web_search] No search API key available');
  return [];
}

/**
 * Search using Brave Search API
 */
async function searchBrave(query: string): Promise<SearchResult[]> {
  const url = new URL('https://api.search.brave.com/res/v1/web/search');
  url.searchParams.set('q', query);
  url.searchParams.set('count', '20');
  url.searchParams.set('freshness', 'py'); // Past year

  try {
    const response = await fetch(url.toString(), {
      headers: {
        'Accept': 'application/json',
        'X-Subscription-Token': BRAVE_API_KEY!,
      },
    });

    if (!response.ok) {
      throw new Error(`Brave API error: ${response.status}`);
    }

    const data = await response.json();
    const webResults = data.web?.results || [];

    return webResults.map((result: Record<string, unknown>) => ({
      title: result.title as string || '',
      url: result.url as string || '',
      description: result.description as string || '',
      type: detectResultType(result.title as string, result.description as string),
    }));
  } catch (error) {
    console.error('Brave search error:', error);
    if (SERPER_API_KEY) {
      return searchSerper(query);
    }
    return [];
  }
}

/**
 * Search using Serper (Google) API
 */
async function searchSerper(query: string): Promise<SearchResult[]> {
  try {
    const response = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'X-API-KEY': SERPER_API_KEY!,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        q: query,
        num: 20,
      }),
    });

    if (!response.ok) {
      throw new Error(`Serper API error: ${response.status}`);
    }

    const data = await response.json();
    const organic = data.organic || [];

    return organic.map((result: Record<string, unknown>) => ({
      title: result.title as string || '',
      url: result.link as string || '',
      description: result.snippet as string || '',
      type: detectResultType(result.title as string, result.snippet as string),
    }));
  } catch (error) {
    console.error('Serper search error:', error);
    return [];
  }
}

/**
 * Search using Gemini API with grounding
 */
async function searchGemini(query: string): Promise<Array<Business | Person>> {
  console.log('[gemini] Starting search for:', query);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_API_KEY}`;
    
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [{
            text: `You are a lead research assistant. Find real businesses/people for this query: "${query}"

Return a JSON array with these fields for each result:
- name: Business or person name
- phone: Phone number if available
- email: Email if available  
- website: Website URL if available
- address: Street address if available
- city: City
- state: State code (e.g., CA, TX)
- title: Job title (for people)
- company: Company name (for people)

Return ONLY a valid JSON array, no other text. Example:
[{"name": "Joe's Pizza", "phone": "(512) 555-1234", "city": "Austin", "state": "TX"}]

Find 5-10 real results.`,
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
      console.error('[gemini] API error:', response.status, error);
      return [];
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    console.log('[gemini] Response:', text.slice(0, 500));

    // Parse JSON from response
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      console.error('[gemini] No JSON array found in response');
      return [];
    }

    const results = JSON.parse(jsonMatch[0]);
    console.log('[gemini] Parsed', results.length, 'results');

    return results.map((item: Record<string, unknown>, idx: number) => {
      const name = (item.name as string) || '';
      const hasPersonFields = item.title || item.company;
      
      if (hasPersonFields) {
        return {
          id: `gemini:person:${idx}:${name.replace(/\s/g, '_')}`,
          name,
          title: item.title as string,
          company: item.company as string,
          email: item.email as string,
          phone: item.phone as string,
          linkedinUrl: item.linkedin as string,
          confidence: 0.65,
          source: 'Gemini Search',
          extractedAt: new Date(),
        } as Person;
      }
      
      return {
        id: `gemini:biz:${idx}:${name.replace(/\s/g, '_')}`,
        name,
        phone: item.phone as string,
        email: item.email as string,
        website: item.website as string,
        address: item.address as string,
        city: item.city as string,
        state: item.state as string,
        source: 'Gemini Search',
        sourceUrl: item.website as string,
        confidence: 0.65,
        extractedAt: new Date(),
      } as Business;
    }).filter((b: Business | Person) => b.name);
  } catch (error) {
    console.error('[gemini] Search error:', error);
    return [];
  }
}

/**
 * Search using Perplexity API (AI-powered search)
 */
async function searchPerplexity(query: string): Promise<Array<Business | Person>> {
  console.log('[perplexity] Starting search for:', query);
  try {
    const response = await fetch('https://api.perplexity.ai/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${PERPLEXITY_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.1-sonar-small-128k-online',
        messages: [
          {
            role: 'system',
            content: 'You are a lead research assistant. Return results as a JSON array of businesses/people with fields: name, phone, email, website, address, city, state, title, company. Only include real businesses you find. Return valid JSON array only, no markdown.',
          },
          {
            role: 'user',
            content: `Find real businesses/people for: ${query}. Return JSON array with name, phone, email, website, address, city, state for each.`,
          },
        ],
        max_tokens: 1000,
        temperature: 0.1,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[perplexity] API error:', response.status, errorText);
      return [];
    }

    const data = await response.json();
    console.log('[perplexity] Response received:', JSON.stringify(data).slice(0, 500));
    const content = data.choices?.[0]?.message?.content || '';
    console.log('[perplexity] Content:', content.slice(0, 500));
    
    // Parse JSON from response
    try {
      // Try to extract JSON array from response
      const jsonMatch = content.match(/\[[\s\S]*\]/);
      if (!jsonMatch) return [];
      
      const results = JSON.parse(jsonMatch[0]);
      
      return results.map((item: Record<string, unknown>, idx: number) => {
        const name = (item.name as string) || '';
        const hasPersonFields = item.title || item.company;
        
        if (hasPersonFields) {
          return {
            id: `perplexity:person:${idx}:${name.replace(/\s/g, '_')}`,
            name,
            title: item.title as string,
            company: item.company as string,
            email: item.email as string,
            phone: item.phone as string,
            linkedinUrl: item.linkedin as string,
            confidence: 0.7,
            source: 'Perplexity',
            extractedAt: new Date(),
          } as Person;
        }
        
        return {
          id: `perplexity:biz:${idx}:${name.replace(/\s/g, '_')}`,
          name,
          phone: item.phone as string,
          email: item.email as string,
          website: item.website as string,
          address: item.address as string,
          city: item.city as string,
          state: item.state as string,
          source: 'Perplexity',
          sourceUrl: item.website as string,
          confidence: 0.7,
          extractedAt: new Date(),
        } as Business;
      }).filter((b: Business | Person) => b.name);
    } catch (e) {
      console.error('Failed to parse Perplexity response:', e);
      return [];
    }
  } catch (error) {
    console.error('Perplexity search error:', error);
    return [];
  }
}

/**
 * Detect if search result is about a business or person
 */
function detectResultType(title: string, description: string): 'business' | 'person' | 'unknown' {
  const text = `${title} ${description}`.toLowerCase();
  
  // Business indicators
  const businessIndicators = [
    'llc', 'inc', 'corp', 'company', 'business', 'store', 'shop',
    'restaurant', 'services', 'solutions', 'agency', 'studio',
    'yelp', 'google maps', 'yellow pages', 'bbb',
  ];
  
  // Person indicators
  const personIndicators = [
    'linkedin', 'founder', 'ceo', 'cto', 'president', 'owner',
    'profile', 'speaker', 'author', 'executive',
  ];
  
  let businessScore = 0;
  let personScore = 0;
  
  for (const indicator of businessIndicators) {
    if (text.includes(indicator)) businessScore++;
  }
  
  for (const indicator of personIndicators) {
    if (text.includes(indicator)) personScore++;
  }
  
  if (businessScore > personScore) return 'business';
  if (personScore > businessScore) return 'person';
  return 'unknown';
}

/**
 * Process search results into leads
 */
function processSearchResults(results: SearchResult[], query: string): Array<Business | Person> {
  const leads: Array<Business | Person> = [];
  const seenNames = new Set<string>();

  for (const result of results) {
    // Skip non-relevant results
    if (!result.title || result.title.length < 3) continue;
    
    // Skip common non-lead pages
    const url = result.url.toLowerCase();
    if (
      url.includes('wikipedia.org') ||
      url.includes('dictionary.') ||
      url.includes('news.') ||
      url.includes('blog.') ||
      url.includes('article')
    ) continue;

    const name = extractName(result.title);
    if (!name || seenNames.has(name.toLowerCase())) continue;
    seenNames.add(name.toLowerCase());

    if (result.type === 'person' || url.includes('linkedin.com/in')) {
      // Extract person info
      const titleMatch = result.description.match(/(?:is|as)\s+(?:a\s+)?([^.]+)/i);
      const companyMatch = result.description.match(/(?:at|@)\s+([^.,]+)/i);
      
      leads.push({
        id: `web:person:${name.replace(/\s/g, '_').toLowerCase()}`,
        name,
        title: titleMatch?.[1]?.trim(),
        company: companyMatch?.[1]?.trim(),
        linkedinUrl: url.includes('linkedin.com') ? result.url : undefined,
        bio: result.description.slice(0, 300),
        confidence: 0.6,
        source: 'Web Search',
        extractedAt: new Date(),
      });
    } else {
      // Extract business info
      const phoneMatch = result.description.match(/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/);
      const addressMatch = result.description.match(/\d+[^,]+,\s*[A-Za-z\s]+,\s*[A-Z]{2}/);
      
      // Parse location
      const location = parseLocation(result.description);
      
      leads.push({
        id: `web:business:${name.replace(/\s/g, '_').toLowerCase()}`,
        name,
        phone: phoneMatch?.[0] ? normalizePhone(phoneMatch[0]) : undefined,
        website: !url.includes('yelp.com') && !url.includes('google.com') ? result.url : undefined,
        address: addressMatch?.[0],
        city: location.city,
        state: location.state,
        source: 'Web Search',
        sourceUrl: result.url,
        confidence: 0.55,
        extractedAt: new Date(),
        rawData: {
          description: result.description,
        },
      });
    }
  }

  return leads;
}

/**
 * Extract name from search result title
 */
function extractName(title: string): string | null {
  // Remove common suffixes
  let name = title
    .split(/\s*[-|–—]\s*/)[0]  // Split on dashes
    .replace(/\s*\([^)]+\)/g, '')  // Remove parentheticals
    .replace(/,.*$/, '')  // Remove everything after comma
    .replace(/LLC|Inc|Corp\.?|Company/gi, '')
    .trim();
  
  if (name.length < 3 || name.length > 80) return null;
  
  // Check if it looks like spam
  if (/^\d|^https?:|^www\./i.test(name)) return null;
  
  return name;
}

/**
 * Parse location from text
 */
function parseLocation(text: string): { city?: string; state?: string } {
  // Pattern: "City, ST" or "City, State"
  const match = text.match(/([A-Za-z\s]+),\s*([A-Z]{2})\b/);
  if (match) {
    return {
      city: match[1].trim(),
      state: match[2],
    };
  }
  return {};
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

export default webSearch;
