/**
 * Google Agent - Scrapes Google My Business / Google Maps listings
 * 
 * Uses Google Places API when available, falls back to search scraping
 */

import type { BusinessLead, RankedSource, ParsedQuery } from '../types/index.ts';
import { BaseAgent, agentRegistry } from './base-agent.ts';

export class GoogleAgent extends BaseAgent {
  private apiKey: string | undefined;

  constructor() {
    super('google', 'google.com');
    this.apiKey = Deno.env.get('GOOGLE_PLACES_API_KEY');
  }

  canHandle(source: RankedSource): boolean {
    return source.domain.includes('google.com') || 
           source.domain.includes('google.') ||
           source.url.includes('maps.google');
  }

  async scrape(source: RankedSource, query: ParsedQuery): Promise<BusinessLead[]> {
    // Prefer API if available
    if (this.apiKey) {
      return this.scrapeViaApi(query);
    }
    
    // Fallback to basic extraction
    return this.scrapeViaHtml(source.url, query);
  }

  private async scrapeViaApi(query: ParsedQuery): Promise<BusinessLead[]> {
    const searchQuery = `${query.businessType} in ${query.location.city}, ${query.location.state}`;
    
    const url = new URL('https://maps.googleapis.com/maps/api/place/textsearch/json');
    url.searchParams.set('query', searchQuery);
    url.searchParams.set('key', this.apiKey!);
    
    try {
      const response = await this.fetchJSON<GooglePlacesResponse>(url.toString());
      
      if (response.status !== 'OK' && response.status !== 'ZERO_RESULTS') {
        throw new Error(`Google Places API error: ${response.status}`);
      }

      const leads: BusinessLead[] = [];

      for (const place of response.results || []) {
        // Get details for each place (for phone/website)
        const details = await this.getPlaceDetails(place.place_id);
        
        leads.push({
          id: this.generateLeadId('google', place.place_id),
          name: this.cleanBusinessName(place.name),
          phone: details?.formatted_phone_number,
          email: undefined, // Google doesn't provide email
          website: details?.website,
          address: place.formatted_address,
          city: query.location.city,
          state: query.location.state,
          rating: place.rating,
          reviewCount: place.user_ratings_total,
          categories: place.types?.filter(t => !t.includes('point_of_interest')),
          source: 'Google Maps',
          sourceUrl: `https://www.google.com/maps/place/?q=place_id:${place.place_id}`,
          confidence: 0.95, // Google is authoritative
          extractedAt: new Date(),
        });
      }

      return leads;
    } catch (error) {
      this.logger.error('Google Places API failed', { error });
      return [];
    }
  }

  private async getPlaceDetails(placeId: string): Promise<PlaceDetails | null> {
    const url = new URL('https://maps.googleapis.com/maps/api/place/details/json');
    url.searchParams.set('place_id', placeId);
    url.searchParams.set('fields', 'formatted_phone_number,website');
    url.searchParams.set('key', this.apiKey!);
    
    try {
      const response = await this.fetchJSON<PlaceDetailsResponse>(url.toString());
      return response.result || null;
    } catch {
      return null;
    }
  }

  private async scrapeViaHtml(url: string, query: ParsedQuery): Promise<BusinessLead[]> {
    // Google heavily blocks scraping, so this is minimal
    this.logger.warn('Scraping Google without API key - limited functionality');
    
    try {
      const html = await this.fetchHTML(url);
      
      // Extract what we can from the page
      const leads: BusinessLead[] = [];
      
      // Look for business names in common patterns
      const namePattern = /<span[^>]*class="[^"]*fontBodyMedium[^"]*"[^>]*>([^<]+)<\/span>/gi;
      let match;
      
      while ((match = namePattern.exec(html)) !== null) {
        const name = this.cleanBusinessName(match[1]);
        if (name.length > 3 && name.length < 80) {
          leads.push({
            id: this.generateLeadId('google', name),
            name,
            city: query.location.city,
            state: query.location.state,
            source: 'Google Maps',
            sourceUrl: url,
            confidence: 0.6, // Lower confidence from scraping
            extractedAt: new Date(),
          });
        }
      }

      return leads.slice(0, 10); // Limit results
    } catch (error) {
      this.logger.error('Google HTML scraping failed', { error });
      return [];
    }
  }
}

// Types for Google Places API
interface GooglePlacesResponse {
  status: string;
  results?: GooglePlace[];
}

interface GooglePlace {
  place_id: string;
  name: string;
  formatted_address: string;
  rating?: number;
  user_ratings_total?: number;
  types?: string[];
}

interface PlaceDetailsResponse {
  result?: PlaceDetails;
}

interface PlaceDetails {
  formatted_phone_number?: string;
  website?: string;
}

// Register the agent
agentRegistry.register(new GoogleAgent());

export { GoogleAgent as default };
