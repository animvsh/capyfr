/**
 * Hunter.io Source - Find email addresses at companies
 * 
 * API docs: https://hunter.io/api-documentation/v2
 * 
 * Features:
 * - Domain search: Find all emails at a company domain
 * - Email finder: Find specific person's email
 * - Email verifier: Verify if email exists
 */

import type { Person } from '../../types.ts';

const HUNTER_API_KEY = Deno.env.get('HUNTER_API_KEY');
const HUNTER_BASE_URL = 'https://api.hunter.io/v2';

export interface HunterEmail {
  value: string;
  type: string; // personal, generic
  confidence: number;
  first_name: string | null;
  last_name: string | null;
  position: string | null;
  seniority: string | null;
  department: string | null;
  linkedin: string | null;
  twitter: string | null;
  phone_number: string | null;
  sources: Array<{
    domain: string;
    uri: string;
    extracted_on: string;
    last_seen_on: string;
  }>;
}

export interface HunterDomainSearchResult {
  domain: string;
  disposable: boolean;
  webmail: boolean;
  accept_all: boolean;
  pattern: string | null;
  organization: string | null;
  description: string | null;
  industry: string | null;
  twitter: string | null;
  facebook: string | null;
  linkedin: string | null;
  instagram: string | null;
  youtube: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  street: string | null;
  headcount: string | null;
  company_type: string | null;
  emails: HunterEmail[];
}

export interface HunterEmailFinderResult {
  first_name: string;
  last_name: string;
  email: string;
  score: number;
  domain: string;
  accept_all: boolean;
  position: string | null;
  twitter: string | null;
  linkedin_url: string | null;
  phone_number: string | null;
  company: string | null;
  sources: Array<{ domain: string; uri: string }>;
}

export interface HunterVerifyResult {
  email: string;
  status: 'valid' | 'invalid' | 'accept_all' | 'unknown';
  score: number;
  regexp: boolean;
  gibberish: boolean;
  disposable: boolean;
  webmail: boolean;
  mx_records: boolean;
  smtp_server: boolean;
  smtp_check: boolean;
  accept_all: boolean;
  block: boolean;
}

/**
 * Check if Hunter.io is available
 */
export function isHunterAvailable(): boolean {
  return !!HUNTER_API_KEY;
}

/**
 * Get domain from company name
 */
function guessDomain(companyName: string): string {
  // Common transformations
  const normalized = companyName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, '')
    .replace(/inc$|llc$|ltd$|corp$|corporation$|company$|co$/i, '');
  
  return `${normalized}.com`;
}

/**
 * Search for all emails at a company domain
 */
export async function searchCompanyEmails(
  companyOrDomain: string,
  options: {
    limit?: number;
    offset?: number;
    type?: 'personal' | 'generic';
    department?: string;
    seniority?: 'junior' | 'senior' | 'executive';
  } = {}
): Promise<{
  success: boolean;
  company?: HunterDomainSearchResult;
  emails?: HunterEmail[];
  error?: string;
}> {
  if (!HUNTER_API_KEY) {
    return {
      success: false,
      error: 'Hunter.io API key not configured. Set HUNTER_API_KEY in environment.',
    };
  }

  // Determine if input is a domain or company name
  const isDomain = companyOrDomain.includes('.') && !companyOrDomain.includes(' ');
  const domain = isDomain ? companyOrDomain : guessDomain(companyOrDomain);

  const params = new URLSearchParams({
    api_key: HUNTER_API_KEY,
    domain,
    limit: String(options.limit || 50),
    offset: String(options.offset || 0),
  });

  if (options.type) params.set('type', options.type);
  if (options.department) params.set('department', options.department);
  if (options.seniority) params.set('seniority', options.seniority);

  try {
    const response = await fetch(`${HUNTER_BASE_URL}/domain-search?${params}`);

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      return {
        success: false,
        error: error.errors?.[0]?.details || `Hunter API error: ${response.status}`,
      };
    }

    const result = await response.json();
    const data = result.data as HunterDomainSearchResult;

    return {
      success: true,
      company: data,
      emails: data.emails || [],
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to search Hunter.io',
    };
  }
}

/**
 * Find a specific person's email at a company
 */
export async function findPersonEmail(
  domain: string,
  firstName: string,
  lastName: string
): Promise<{
  success: boolean;
  result?: HunterEmailFinderResult;
  error?: string;
}> {
  if (!HUNTER_API_KEY) {
    return {
      success: false,
      error: 'Hunter.io API key not configured. Set HUNTER_API_KEY in environment.',
    };
  }

  const params = new URLSearchParams({
    api_key: HUNTER_API_KEY,
    domain,
    first_name: firstName,
    last_name: lastName,
  });

  try {
    const response = await fetch(`${HUNTER_BASE_URL}/email-finder?${params}`);

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      return {
        success: false,
        error: error.errors?.[0]?.details || `Hunter API error: ${response.status}`,
      };
    }

    const result = await response.json();
    return {
      success: true,
      result: result.data as HunterEmailFinderResult,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to find email',
    };
  }
}

/**
 * Verify if an email address is valid
 */
export async function verifyEmail(email: string): Promise<{
  success: boolean;
  result?: HunterVerifyResult;
  error?: string;
}> {
  if (!HUNTER_API_KEY) {
    return {
      success: false,
      error: 'Hunter.io API key not configured. Set HUNTER_API_KEY in environment.',
    };
  }

  const params = new URLSearchParams({
    api_key: HUNTER_API_KEY,
    email,
  });

  try {
    const response = await fetch(`${HUNTER_BASE_URL}/email-verifier?${params}`);

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      return {
        success: false,
        error: error.errors?.[0]?.details || `Hunter API error: ${response.status}`,
      };
    }

    const result = await response.json();
    return {
      success: true,
      result: result.data as HunterVerifyResult,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to verify email',
    };
  }
}

/**
 * Convert Hunter emails to Person type for consistency
 */
export function hunterEmailsToPeople(
  emails: HunterEmail[],
  company?: string
): Person[] {
  return emails
    .filter(e => e.value && e.type === 'personal') // Only personal emails
    .map(e => ({
      id: `hunter:${e.value}`,
      name: [e.first_name, e.last_name].filter(Boolean).join(' ') || 'Unknown',
      title: e.position || undefined,
      company: company || undefined,
      email: e.value,
      phone: e.phone_number || undefined,
      linkedinUrl: e.linkedin || undefined,
      twitterUrl: e.twitter || undefined,
      confidence: (e.confidence || 50) / 100,
      source: 'Hunter.io',
      extractedAt: new Date(),
    }));
}

/**
 * Search company by name and return Person array
 */
export async function searchHunter(companyName: string): Promise<Person[]> {
  if (!HUNTER_API_KEY) {
    console.warn('No HUNTER_API_KEY, Hunter search unavailable');
    return [];
  }

  const result = await searchCompanyEmails(companyName, {
    limit: 50,
    type: 'personal',
  });

  if (!result.success || !result.emails) {
    console.error('Hunter search failed:', result.error);
    return [];
  }

  return hunterEmailsToPeople(result.emails, result.company?.organization || companyName);
}

export default {
  isHunterAvailable,
  searchCompanyEmails,
  findPersonEmail,
  verifyEmail,
  hunterEmailsToPeople,
  searchHunter,
};
