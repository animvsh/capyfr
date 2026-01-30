/**
 * Lead Agent - Specialized agent for lead discovery with concise responses
 */

import { BusinessLead, DeduplicatedLead, ParsedQuery } from '../types/index.ts';
import { 
  postProcessResponse, 
  classifyQuery,
  QueryAnalysis,
} from '../../../../src/lib/response-controller.ts';

// ============= Types =============

export interface LeadSearchResult {
  leads: DeduplicatedLead[];
  formattedResponse: string;
  query: ParsedQuery;
  totalFound: number;
}

// ============= Lead Response Formatter =============

/**
 * Format lead results concisely
 */
export function formatLeadResults(
  leads: DeduplicatedLead[],
  query: ParsedQuery,
  maxDisplay: number = 10
): string {
  if (leads.length === 0) {
    return `No ${query.businessType} found in ${query.location.city || query.location.region}.`;
  }
  
  const displayLeads = leads.slice(0, maxDisplay);
  const lines: string[] = [];
  
  // One-line summary
  const locationStr = [query.location.city, query.location.state]
    .filter(Boolean)
    .join(', ');
  lines.push(`Found ${leads.length} ${query.businessType} in ${locationStr}.`);
  lines.push('');
  
  // Format each lead
  displayLeads.forEach((lead, i) => {
    const num = i + 1;
    const name = lead.name;
    const company = lead.categories?.[0] || '';
    
    // Primary line
    let primaryLine = `${num}. **${name}**`;
    if (company && company !== name) {
      primaryLine += ` - ${company}`;
    }
    lines.push(primaryLine);
    
    // Contact line
    const contacts: string[] = [];
    if (lead.email) contacts.push(`📧 ${lead.email}`);
    if (lead.phone) contacts.push(`📞 ${lead.phone}`);
    if (contacts.length > 0) {
      lines.push(`   ${contacts.join(' | ')}`);
    }
    
    // Location (if available, keep brief)
    if (lead.city && lead.city !== query.location.city) {
      lines.push(`   📍 ${lead.city}`);
    }
    
    lines.push('');
  });
  
  // Show more indicator (no verbose offer to help)
  if (leads.length > maxDisplay) {
    lines.push(`+${leads.length - maxDisplay} more`);
  }
  
  return lines.join('\n').trim();
}

/**
 * Format a single lead detail view
 */
export function formatLeadDetail(lead: DeduplicatedLead): string {
  const lines: string[] = [];
  
  lines.push(`**${lead.name}**`);
  
  if (lead.categories?.length) {
    lines.push(lead.categories.slice(0, 2).join(', '));
  }
  
  lines.push('');
  
  if (lead.email) lines.push(`📧 ${lead.email}`);
  if (lead.phone) lines.push(`📞 ${lead.phone}`);
  if (lead.website) lines.push(`🌐 ${lead.website}`);
  
  if (lead.address) {
    const addr = [lead.address, lead.city, lead.state, lead.zip]
      .filter(Boolean)
      .join(', ');
    lines.push(`📍 ${addr}`);
  }
  
  if (lead.rating) {
    const stars = '⭐'.repeat(Math.round(lead.rating));
    lines.push(`${stars} ${lead.rating} (${lead.reviewCount || 0} reviews)`);
  }
  
  return lines.join('\n');
}

/**
 * Generate a brief summary of lead search
 */
export function summarizeSearch(
  leads: DeduplicatedLead[],
  query: ParsedQuery
): string {
  const locationStr = query.location.city || query.location.region || query.location.country;
  
  if (leads.length === 0) {
    return `No results for ${query.businessType} in ${locationStr}.`;
  }
  
  // Get email/phone counts
  const withEmail = leads.filter(l => l.email).length;
  const withPhone = leads.filter(l => l.phone).length;
  
  return `${leads.length} ${query.businessType} in ${locationStr}. ${withEmail} with email, ${withPhone} with phone.`;
}

// ============= Response Templates =============

/**
 * Get a response template based on the action
 */
export const ResponseTemplates = {
  noResults: (query: ParsedQuery) => 
    `No ${query.businessType} found in ${query.location.city || query.location.region}.`,
  
  searchComplete: (count: number, location: string) =>
    `Found ${count} results in ${location}.`,
  
  exportComplete: (count: number, format: string) =>
    `Exported ${count} leads to ${format}.`,
  
  addedToList: (name: string, listName: string) =>
    `Added ${name} to ${listName}.`,
  
  error: (action: string) =>
    `Couldn't ${action}. Try again or rephrase.`,
};

// ============= Exports =============

export const LeadAgent = {
  formatLeadResults,
  formatLeadDetail,
  summarizeSearch,
  ResponseTemplates,
};

export default LeadAgent;
