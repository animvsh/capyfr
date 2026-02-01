/**
 * Google Maps Source - Search businesses via Google Places
 * Uses Places API if available, falls back to web search pattern
 */

import type { Business } from '../../types.ts';

const GOOGLE_API_KEY = Deno.env.get('GOOGLE_PLACES_API_KEY');

interface GooglePlace {
  place_id: string;
  name: string;
  formatted_address: string;
  rating?: number;
  user_ratings_total?: number;
  types?: string[];
  geometry?: {
    location: { lat: number; lng: number };
  };
  opening_hours?: {
    open_now?: boolean;
  };
}

interface PlaceDetails {
  formatted_phone_number?: string;
  website?: string;
  opening_hours?: {
    weekday_text?: string[];
  };
}

/**
 * Search Google Maps for businesses
 */
export async function searchGoogleMaps(query: string, location: string): Promise<Business[]> {
  if (GOOGLE_API_KEY) {
    return searchViaApi(query, location);
  }
  return searchViaSerper(query, location);
}

/**
 * Search using Google Places API
 */
async function searchViaApi(query: string, location: string): Promise<Business[]> {
  const searchQuery = `${query} in ${location}`;
  
  const url = new URL('https://maps.googleapis.com/maps/api/place/textsearch/json');
  url.searchParams.set('query', searchQuery);
  url.searchParams.set('key', GOOGLE_API_KEY!);

  try {
    const response = await fetch(url.toString());
    
    if (!response.ok) {
      throw new Error(`Google Places API error: ${response.status}`);
    }

    const data = await response.json();
    
    if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
      throw new Error(`Google Places API status: ${data.status}`);
    }

    const places: GooglePlace[] = data.results || [];
    const leads: Business[] = [];

    // Fetch details for each place (in parallel, limited)
    const detailsPromises = places.slice(0, 10).map(place => 
      getPlaceDetails(place.place_id)
    );
    const allDetails = await Promise.all(detailsPromises);

    for (let i = 0; i < Math.min(places.length, 10); i++) {
      const place = places[i];
      const details = allDetails[i];
      const parsedAddress = parseAddress(place.formatted_address);

      leads.push({
        id: `google:${place.place_id}`,
        name: place.name,
        phone: details?.formatted_phone_number,
        website: details?.website,
        address: place.formatted_address,
        city: parsedAddress.city,
        state: parsedAddress.state,
        zip: parsedAddress.zip,
        rating: place.rating,
        reviewCount: place.user_ratings_total,
        categories: place.types?.filter(t => 
          !['point_of_interest', 'establishment'].includes(t)
        ).map(t => t.replace(/_/g, ' ')),
        source: 'Google Maps',
        sourceUrl: `https://www.google.com/maps/place/?q=place_id:${place.place_id}`,
        confidence: 0.95,
        extractedAt: new Date(),
        rawData: {
          openNow: place.opening_hours?.open_now,
          hours: details?.opening_hours?.weekday_text,
        },
      });
    }

    return leads;
  } catch (error) {
    console.error('Google Places API error:', error);
    return searchViaSerper(query, location);
  }
}

/**
 * Get detailed info for a place
 */
async function getPlaceDetails(placeId: string): Promise<PlaceDetails | null> {
  const url = new URL('https://maps.googleapis.com/maps/api/place/details/json');
  url.searchParams.set('place_id', placeId);
  url.searchParams.set('fields', 'formatted_phone_number,website,opening_hours');
  url.searchParams.set('key', GOOGLE_API_KEY!);

  try {
    const response = await fetch(url.toString());
    const data = await response.json();
    return data.result || null;
  } catch {
    return null;
  }
}

/**
 * Fallback: Use Serper.dev for Google search results
 */
async function searchViaSerper(query: string, location: string): Promise<Business[]> {
  const serperKey = Deno.env.get('SERPER_API_KEY');
  if (!serperKey) {
    console.warn('No SERPER_API_KEY, cannot search Google Maps');
    return [];
  }

  const searchQuery = `${query} ${location} site:google.com/maps`;

  try {
    const response = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'X-API-KEY': serperKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        q: `${query} in ${location}`,
        location: location,
        type: 'places',
        num: 20,
      }),
    });

    if (!response.ok) {
      throw new Error(`Serper API error: ${response.status}`);
    }

    const data = await response.json();
    const places = data.places || [];

    return places.map((place: Record<string, unknown>, idx: number) => {
      const address = place.address as string || '';
      const parsedAddress = parseAddress(address);

      return {
        id: `google:serper:${idx}:${(place.title as string || '').replace(/\s/g, '_')}`,
        name: place.title as string || '',
        phone: place.phoneNumber as string,
        website: place.website as string,
        address: address,
        city: parsedAddress.city,
        state: parsedAddress.state,
        zip: parsedAddress.zip,
        rating: place.rating as number,
        reviewCount: place.reviewsCount as number,
        categories: place.category ? [place.category as string] : undefined,
        source: 'Google Maps',
        sourceUrl: place.link as string || '',
        confidence: 0.85,
        extractedAt: new Date(),
      } as Business;
    });
  } catch (error) {
    console.error('Serper search error:', error);
    return [];
  }
}

/**
 * Parse address into components
 */
function parseAddress(address: string): { city?: string; state?: string; zip?: string } {
  // Pattern: "123 Main St, City, ST 12345, USA"
  const parts = address.split(',').map(s => s.trim());
  
  if (parts.length < 2) return {};

  // Find state and zip (usually second to last or last before country)
  let city: string | undefined;
  let state: string | undefined;
  let zip: string | undefined;

  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i];
    
    // Skip country
    if (part === 'USA' || part === 'United States') continue;
    
    // Look for state + zip pattern
    const stateZipMatch = part.match(/([A-Z]{2})\s*(\d{5}(?:-\d{4})?)/);
    if (stateZipMatch) {
      state = stateZipMatch[1];
      zip = stateZipMatch[2];
      if (i > 0) city = parts[i - 1];
      break;
    }
    
    // Look for just state
    const stateMatch = part.match(/^([A-Z]{2})$/);
    if (stateMatch && !state) {
      state = stateMatch[1];
      if (i > 0) city = parts[i - 1];
    }
  }

  return { city, state, zip };
}

export default searchGoogleMaps;
