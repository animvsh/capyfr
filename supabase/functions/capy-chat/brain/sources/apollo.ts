/**
 * Apollo Source - Search B2B contacts with verified emails
 */

import type { Person } from '../../types.ts';

const APOLLO_API_KEY = Deno.env.get('APOLLO_API_KEY');

interface ApolloContact {
  id: string;
  first_name: string;
  last_name: string;
  name: string;
  title: string;
  email: string;
  email_status: string;
  phone_numbers?: Array<{ raw_number: string; type: string }>;
  linkedin_url: string;
  organization_name?: string;
  organization?: {
    name: string;
    website_url: string;
    industry: string;
    estimated_num_employees: number;
  };
  city?: string;
  state?: string;
  country?: string;
}

/**
 * Search Apollo for B2B contacts
 */
export async function searchApollo(query: string): Promise<Person[]> {
  if (!APOLLO_API_KEY) {
    console.warn('No APOLLO_API_KEY, Apollo search unavailable');
    return [];
  }

  // Parse query into search parameters
  const params = parseApolloQuery(query);

  try {
    const response = await fetch('https://api.apollo.io/v1/mixed_people/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
        'X-Api-Key': APOLLO_API_KEY,
      },
      body: JSON.stringify({
        q_keywords: params.keywords,
        person_titles: params.titles,
        person_locations: params.locations,
        organization_industry_tag_ids: params.industries,
        page: 1,
        per_page: 25,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Apollo API error: ${response.status} - ${errorText}`);
    }

    const data = await response.json();
    const contacts: ApolloContact[] = data.people || [];

    return contacts.map(contact => ({
      id: `apollo:${contact.id}`,
      name: contact.name || `${contact.first_name} ${contact.last_name}`,
      title: contact.title,
      company: contact.organization_name || contact.organization?.name,
      email: contact.email_status === 'verified' ? contact.email : undefined,
      phone: contact.phone_numbers?.[0]?.raw_number,
      linkedinUrl: contact.linkedin_url,
      confidence: contact.email_status === 'verified' ? 0.95 : 0.7,
      source: 'Apollo',
      extractedAt: new Date(),
    }));
  } catch (error) {
    console.error('Apollo search error:', error);
    return [];
  }
}

/**
 * Parse natural language query into Apollo API parameters
 */
function parseApolloQuery(query: string): {
  keywords: string;
  titles: string[];
  locations: string[];
  industries: string[];
} {
  const lower = query.toLowerCase();
  
  // Extract titles
  const titlePatterns = [
    'ceo', 'cto', 'cfo', 'coo', 'cmo', 'cio',
    'founder', 'co-founder', 'cofounder',
    'owner', 'president', 'director',
    'vp', 'vice president',
    'head of', 'manager', 'lead',
    'engineer', 'developer', 'architect',
    'sales', 'marketing', 'operations',
  ];
  
  const titles: string[] = [];
  for (const pattern of titlePatterns) {
    if (lower.includes(pattern)) {
      titles.push(pattern);
    }
  }
  
  // Extract locations
  const locations: string[] = [];
  const locationMatch = query.match(/(?:in|at|near|from)\s+([^,]+(?:,\s*[A-Z]{2})?)/i);
  if (locationMatch) {
    locations.push(locationMatch[1].trim());
  }
  
  // Map industries
  const industryMap: Record<string, string> = {
    'tech': 'technology',
    'ai': 'artificial intelligence',
    'saas': 'software as a service',
    'startup': 'startups',
    'healthcare': 'health care',
    'fintech': 'financial technology',
    'edtech': 'education technology',
    'ecommerce': 'e-commerce',
    'retail': 'retail',
    'restaurant': 'restaurants',
    'real estate': 'real estate',
    'construction': 'construction',
    'manufacturing': 'manufacturing',
    'consulting': 'management consulting',
    'marketing': 'marketing and advertising',
    'legal': 'law practice',
    'accounting': 'accounting',
    'finance': 'financial services',
  };
  
  const industries: string[] = [];
  for (const [key, value] of Object.entries(industryMap)) {
    if (lower.includes(key)) {
      industries.push(value);
    }
  }
  
  // Remove matched patterns from keywords
  let keywords = query;
  for (const title of titles) {
    keywords = keywords.replace(new RegExp(title, 'gi'), '');
  }
  if (locationMatch) {
    keywords = keywords.replace(locationMatch[0], '');
  }
  keywords = keywords.replace(/\s+/g, ' ').trim();
  
  return {
    keywords,
    titles,
    locations,
    industries,
  };
}

export default searchApollo;
