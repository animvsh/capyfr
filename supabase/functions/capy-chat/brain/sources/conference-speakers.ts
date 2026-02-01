/**
 * Conference Speakers Source - Find speakers at industry events
 */

import type { Speaker } from '../../types.ts';

/**
 * Find conference speakers for a topic
 */
export async function findConferenceSpeakers(topic: string): Promise<Speaker[]> {
  const serperKey = Deno.env.get('SERPER_API_KEY');
  
  if (serperKey) {
    return searchViaSerpApi(topic, serperKey);
  }
  
  return searchViaDirectScrape(topic);
}

/**
 * Search for conference speakers via SERP API
 */
async function searchViaSerpApi(topic: string, apiKey: string): Promise<Speaker[]> {
  const speakers: Speaker[] = [];
  
  // Search for conference speaker pages
  const queries = [
    `"${topic}" conference speakers 2024`,
    `"${topic}" summit speakers`,
    `"${topic}" keynote speaker`,
    `"${topic}" conference agenda speakers`,
  ];

  try {
    const response = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'X-API-KEY': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        q: queries[0],
        num: 20,
      }),
    });

    if (!response.ok) return [];

    const data = await response.json();
    const organic = data.organic || [];

    // Process each result
    for (const result of organic) {
      const url = result.link as string || '';
      const title = result.title as string || '';
      const snippet = result.snippet as string || '';
      
      // Check if this looks like a speaker page
      if (
        url.includes('speaker') ||
        url.includes('agenda') ||
        title.toLowerCase().includes('speaker') ||
        snippet.toLowerCase().includes('keynote')
      ) {
        // Try to scrape the page for speakers
        const pageSpeakers = await scrapeConferencePage(url, topic);
        speakers.push(...pageSpeakers);
        
        if (speakers.length >= 20) break;
      }
    }

    return speakers;
  } catch (error) {
    console.error('Conference speaker search error:', error);
    return [];
  }
}

/**
 * Scrape a conference page for speaker info
 */
async function scrapeConferencePage(url: string, topic: string): Promise<Speaker[]> {
  const speakers: Speaker[] = [];

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });

    if (!response.ok) return [];

    const html = await response.text();
    
    // Extract conference name from title
    const titleMatch = html.match(/<title>([^<]+)</i);
    const conferenceName = titleMatch?.[1]?.split(/\s*[-|]\s*/)[0]?.trim() || 'Conference';
    
    // Look for year
    const yearMatch = html.match(/20(2[3-5])/);
    const year = yearMatch ? parseInt(`20${yearMatch[1]}`) : new Date().getFullYear();

    // Try JSON-LD first
    const jsonLdMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
    
    for (const match of jsonLdMatches) {
      try {
        const data = JSON.parse(match[1]);
        const items = Array.isArray(data) ? data : [data];
        
        for (const item of items) {
          if (item['@type'] === 'Person') {
            speakers.push({
              name: item.name,
              title: item.jobTitle,
              company: item.worksFor?.name,
              bio: item.description,
              linkedinUrl: item.sameAs?.find((s: string) => s.includes('linkedin')),
              twitterUrl: item.sameAs?.find((s: string) => s.includes('twitter')),
              conference: conferenceName,
              year,
              topic,
              source: url,
            });
          } else if (item['@type'] === 'Event' && item.performer) {
            const performers = Array.isArray(item.performer) ? item.performer : [item.performer];
            for (const performer of performers) {
              if (performer.name) {
                speakers.push({
                  name: performer.name,
                  title: performer.jobTitle,
                  company: performer.worksFor?.name,
                  conference: item.name || conferenceName,
                  year,
                  topic,
                  source: url,
                });
              }
            }
          }
        }
      } catch {
        // Invalid JSON
      }
    }

    // Pattern matching for speaker cards
    const speakerPatterns = [
      /<(?:div|article)[^>]*class="[^"]*speaker[^"]*"[^>]*>([\s\S]*?)<\/(?:div|article)>/gi,
      /<(?:div|li)[^>]*class="[^"]*(?:team-member|presenter|panelist)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|li)>/gi,
    ];

    for (const pattern of speakerPatterns) {
      let match;
      while ((match = pattern.exec(html)) !== null) {
        const block = match[1];
        
        // Extract name
        const nameMatch = block.match(/<(?:h[2-4]|strong|span)[^>]*class="[^"]*(?:name|title)[^"]*"[^>]*>([^<]+)</i) ||
                          block.match(/<(?:h[2-4]|strong)[^>]*>([^<]+)</i);
        if (!nameMatch) continue;
        
        const name = cleanText(nameMatch[1]);
        if (name.length < 3 || name.length > 60) continue;
        if (speakers.some(s => s.name === name)) continue;
        
        // Extract title and company
        const titleMatch = block.match(/<(?:p|span|div)[^>]*class="[^"]*(?:title|role|position)[^"]*"[^>]*>([^<]+)</i);
        const companyMatch = block.match(/<(?:p|span|div)[^>]*class="[^"]*(?:company|org)[^"]*"[^>]*>([^<]+)</i);
        
        // Extract social links
        const linkedinMatch = block.match(/href="([^"]*linkedin\.com\/in\/[^"]+)"/i);
        const twitterMatch = block.match(/href="([^"]*twitter\.com\/[^"]+)"/i) ||
                             block.match(/href="([^"]*x\.com\/[^"]+)"/i);
        
        // Extract bio
        const bioMatch = block.match(/<(?:p|div)[^>]*class="[^"]*(?:bio|description|about)[^"]*"[^>]*>([\s\S]*?)<\/(?:p|div)>/i);
        
        speakers.push({
          name,
          title: titleMatch ? cleanText(titleMatch[1]) : undefined,
          company: companyMatch ? cleanText(companyMatch[1]) : undefined,
          bio: bioMatch ? cleanText(bioMatch[1]).slice(0, 500) : undefined,
          linkedinUrl: linkedinMatch?.[1],
          twitterUrl: twitterMatch?.[1],
          conference: conferenceName,
          year,
          topic,
          source: url,
        });
      }
    }

    return speakers.slice(0, 15);
  } catch (error) {
    console.error('Conference page scraping error:', error);
    return [];
  }
}

/**
 * Fallback: Direct scrape of known conference sites
 */
async function searchViaDirectScrape(topic: string): Promise<Speaker[]> {
  // Known conference sites for common topics
  const conferenceSites: Record<string, string[]> = {
    'ai': [
      'https://nips.cc/Conferences/2024/Schedule',
      'https://icml.cc/Conferences/2024/Schedule',
    ],
    'startup': [
      'https://saastr.com/annual/speakers/',
      'https://techcrunch.com/events/tc-disrupt-2024/speakers/',
    ],
    'marketing': [
      'https://www.hubspot.com/inbound/speakers',
      'https://www.contentmarketingworld.com/speakers/',
    ],
    'product': [
      'https://www.productworld.co/speakers',
    ],
    'sales': [
      'https://dreamforce.com/speakers/',
    ],
  };

  // Check if we have known sites for this topic
  const topicLower = topic.toLowerCase();
  for (const [key, urls] of Object.entries(conferenceSites)) {
    if (topicLower.includes(key)) {
      const speakers: Speaker[] = [];
      
      for (const url of urls.slice(0, 2)) {
        const pageSpeakers = await scrapeConferencePage(url, topic);
        speakers.push(...pageSpeakers);
      }
      
      return speakers;
    }
  }

  return [];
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

export default findConferenceSpeakers;
