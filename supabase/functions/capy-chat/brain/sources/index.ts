/**
 * Source Registry - Manages all data source integrations
 */

import type { Action, Business, Person, Filing, Speaker, SourceType } from '../../types.ts';
import { searchYelp } from './yelp.ts';
import { searchGoogleMaps } from './google-maps.ts';
import { scrapeYellowPages } from './yellow-pages.ts';
import { searchLinkedIn } from './linkedin.ts';
import { searchApollo } from './apollo.ts';
import { searchCrunchbase } from './crunchbase.ts';
import { searchStateRegistry } from './business-registry.ts';
import { scrapeWebsite } from './website.ts';
import { findConferenceSpeakers } from './conference-speakers.ts';
import { webSearch } from './web-search.ts';
import { searchHunter, isHunterAvailable } from './hunter.ts';

export type SourceResult = Business | Person | Filing | Speaker;

export interface SourceHandler {
  execute: (query: string, params?: Record<string, unknown>) => Promise<SourceResult[]>;
  isAvailable: () => boolean;
}

export class SourceRegistry {
  private handlers: Map<SourceType, SourceHandler>;
  private static sourceCapabilities: Record<SourceType, { 
    needsApi: boolean; 
    bestFor: string[];
    fallbackAvailable: boolean;
  }> = {
    'yelp': { needsApi: false, bestFor: ['restaurants', 'local_services'], fallbackAvailable: true },
    'google_maps': { needsApi: true, bestFor: ['businesses', 'local'], fallbackAvailable: false },
    'yellow_pages': { needsApi: false, bestFor: ['businesses', 'services'], fallbackAvailable: true },
    'linkedin': { needsApi: true, bestFor: ['people', 'roles', 'companies'], fallbackAvailable: true },
    'apollo': { needsApi: true, bestFor: ['b2b_contacts', 'emails'], fallbackAvailable: false },
    'crunchbase': { needsApi: true, bestFor: ['startups', 'founders', 'funding'], fallbackAvailable: false },
    'business_registry': { needsApi: false, bestFor: ['owners', 'llc', 'incorporation'], fallbackAvailable: true },
    'website': { needsApi: false, bestFor: ['contacts', 'emails'], fallbackAvailable: true },
    'conference': { needsApi: false, bestFor: ['speakers', 'events'], fallbackAvailable: true },
    'web_search': { needsApi: true, bestFor: ['general', 'niche'], fallbackAvailable: false },
    'hunter': { needsApi: true, bestFor: ['company_emails', 'email_lookup'], fallbackAvailable: false },
  };

  constructor() {
    this.handlers = new Map();
    this.registerDefaults();
  }

  private registerDefaults(): void {
    const hasGeminiKey = !!Deno.env.get('GEMINI_API_KEY');
    const hasSerperKey = !!Deno.env.get('SERPER_API_KEY');
    const hasBraveKey = !!Deno.env.get('BRAVE_API_KEY');
    const hasPerplexityKey = !!Deno.env.get('PERPLEXITY_API_KEY');
    const hasWebSearchCapability = hasGeminiKey || hasSerperKey || hasBraveKey || hasPerplexityKey;

    // Yelp - always available but may get blocked
    this.handlers.set('yelp', {
      execute: async (query, params) => {
        const [term, location] = this.parseTermLocation(query);
        return searchYelp(term, location);
      },
      isAvailable: () => true,
    });

    // Google Maps - needs GOOGLE_PLACES_API_KEY or SERPER_API_KEY
    this.handlers.set('google_maps', {
      execute: async (query, params) => {
        const [term, location] = this.parseTermLocation(query);
        return searchGoogleMaps(term, location);
      },
      isAvailable: () => !!Deno.env.get('GOOGLE_PLACES_API_KEY') || hasSerperKey,
    });

    // Yellow Pages - always available (scraping)
    this.handlers.set('yellow_pages', {
      execute: async (query, params) => {
        const [category, location] = this.parseTermLocation(query);
        return scrapeYellowPages(category, location);
      },
      isAvailable: () => true,
    });

    // LinkedIn - needs Serper or Gemini for fallback (Clado requires auth now)
    this.handlers.set('linkedin', {
      execute: async (query, params) => {
        return searchLinkedIn(query);
      },
      isAvailable: () => hasSerperKey || hasGeminiKey,
    });

    // Apollo - needs API key
    this.handlers.set('apollo', {
      execute: async (query, params) => {
        return searchApollo(query);
      },
      isAvailable: () => !!Deno.env.get('APOLLO_API_KEY'),
    });

    // Crunchbase - needs API key or Serper
    this.handlers.set('crunchbase', {
      execute: async (query) => {
        return searchCrunchbase(query);
      },
      isAvailable: () => !!Deno.env.get('CRUNCHBASE_API_KEY') || hasSerperKey,
    });

    // Business Registry - always available
    this.handlers.set('business_registry', {
      execute: async (query, params) => {
        const state = params?.state as string || this.extractState(query);
        const businessName = params?.businessName as string || query;
        return searchStateRegistry(state, businessName);
      },
      isAvailable: () => true,
    });

    // Website Scraper - always available
    this.handlers.set('website', {
      execute: async (query, params) => {
        const url = params?.url as string || query;
        return scrapeWebsite(url);
      },
      isAvailable: () => true,
    });

    // Conference Speakers - needs Serper
    this.handlers.set('conference', {
      execute: async (query) => {
        return findConferenceSpeakers(query);
      },
      isAvailable: () => hasSerperKey,
    });

    // Web Search - needs at least one search API
    this.handlers.set('web_search', {
      execute: async (query) => {
        return webSearch(query);
      },
      isAvailable: () => hasWebSearchCapability,
    });

    // Hunter.io - needs API key
    this.handlers.set('hunter', {
      execute: async (query, params) => {
        return searchHunter(query);
      },
      isAvailable: () => isHunterAvailable(),
    });
  }
  
  /**
   * Get detailed availability status for all sources
   */
  getSourceStatus(): Record<SourceType, { available: boolean; reason?: string }> {
    const status: Record<string, { available: boolean; reason?: string }> = {};
    
    for (const [source, handler] of this.handlers) {
      const available = handler.isAvailable();
      status[source] = {
        available,
        reason: available ? undefined : `Missing required API key(s)`,
      };
    }
    
    return status as Record<SourceType, { available: boolean; reason?: string }>;
  }

  /**
   * Execute an action against a source
   */
  async execute(action: Action): Promise<SourceResult[]> {
    const handler = this.handlers.get(action.source);
    
    if (!handler) {
      console.warn(`No handler for source: ${action.source}`);
      return [];
    }

    if (!handler.isAvailable()) {
      console.warn(`Source not available: ${action.source}`);
      return [];
    }

    try {
      return await handler.execute(action.query, action.params);
    } catch (error) {
      console.error(`Source ${action.source} failed:`, error);
      return [];
    }
  }

  /**
   * Get list of available sources
   */
  getAvailableSources(): SourceType[] {
    const available: SourceType[] = [];
    
    for (const [source, handler] of this.handlers) {
      if (handler.isAvailable()) {
        available.push(source);
      }
    }
    
    return available;
  }

  /**
   * Parse "term in location" format
   */
  private parseTermLocation(query: string): [string, string] {
    const match = query.match(/^(.+?)\s+(?:in|near|around)\s+(.+)$/i);
    if (match) {
      return [match[1].trim(), match[2].trim()];
    }
    
    // Try comma split
    const parts = query.split(',').map(s => s.trim());
    if (parts.length >= 2) {
      return [parts[0], parts.slice(1).join(', ')];
    }
    
    return [query, ''];
  }

  /**
   * Extract state from query
   */
  private extractState(query: string): string {
    // Look for 2-letter state code
    const stateMatch = query.match(/\b([A-Z]{2})\b/);
    if (stateMatch) return stateMatch[1];
    
    // Look for common state names
    const states: Record<string, string> = {
      'california': 'CA', 'texas': 'TX', 'florida': 'FL', 'new york': 'NY',
      'illinois': 'IL', 'pennsylvania': 'PA', 'ohio': 'OH', 'georgia': 'GA',
      'north carolina': 'NC', 'michigan': 'MI', 'new jersey': 'NJ',
      'virginia': 'VA', 'washington': 'WA', 'arizona': 'AZ', 'massachusetts': 'MA',
      'tennessee': 'TN', 'indiana': 'IN', 'missouri': 'MO', 'maryland': 'MD',
      'wisconsin': 'WI', 'colorado': 'CO', 'minnesota': 'MN', 'south carolina': 'SC',
      'alabama': 'AL', 'louisiana': 'LA', 'kentucky': 'KY', 'oregon': 'OR',
      'oklahoma': 'OK', 'connecticut': 'CT', 'utah': 'UT', 'iowa': 'IA',
      'nevada': 'NV', 'arkansas': 'AR', 'mississippi': 'MS', 'kansas': 'KS',
      'new mexico': 'NM', 'nebraska': 'NE', 'idaho': 'ID', 'west virginia': 'WV',
      'hawaii': 'HI', 'new hampshire': 'NH', 'maine': 'ME', 'montana': 'MT',
      'rhode island': 'RI', 'delaware': 'DE', 'south dakota': 'SD',
      'north dakota': 'ND', 'alaska': 'AK', 'vermont': 'VT', 'wyoming': 'WY',
    };
    
    const lower = query.toLowerCase();
    for (const [name, code] of Object.entries(states)) {
      if (lower.includes(name)) return code;
    }
    
    return 'CA'; // Default
  }
}

export default SourceRegistry;
