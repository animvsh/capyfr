/**
 * Demo Agent - Returns realistic mock data for testing/demo purposes
 * Enable with DEMO_MODE=true environment variable
 */

import type { BusinessLead, RankedSource, ParsedQuery } from '../types/index.ts';
import { BaseAgent, agentRegistry } from './base-agent.ts';

// Realistic mock business data by industry
const MOCK_BUSINESSES: Record<string, Array<Partial<BusinessLead>>> = {
  plumber: [
    { name: "Ace Plumbing & Rooter", phone: "(305) 555-0101", rating: 4.8, reviewCount: 234, categories: ["Plumber", "Water Heater Repair"] },
    { name: "Mike's Drain Service", phone: "(305) 555-0102", email: "mike@mikesdrain.com", rating: 4.6, reviewCount: 189, categories: ["Plumber", "Drain Cleaning"] },
    { name: "24/7 Emergency Plumbing", phone: "(305) 555-0103", website: "https://247plumbing.com", rating: 4.9, reviewCount: 412, categories: ["Emergency Plumber"] },
    { name: "Budget Plumbers Inc", phone: "(305) 555-0104", email: "info@budgetplumbers.com", rating: 4.3, reviewCount: 156, categories: ["Plumber"] },
    { name: "Elite Pipe Solutions", phone: "(305) 555-0105", rating: 4.7, reviewCount: 98, categories: ["Plumber", "Pipe Repair"] },
    { name: "Green Valley Plumbing", phone: "(305) 555-0106", email: "contact@greenvalley.com", rating: 4.5, reviewCount: 267, categories: ["Plumber", "Eco-Friendly"] },
    { name: "Fast Flow Plumbing Co", phone: "(305) 555-0107", website: "https://fastflow.com", rating: 4.4, reviewCount: 143, categories: ["Plumber"] },
    { name: "Royal Flush Services", phone: "(305) 555-0108", rating: 4.2, reviewCount: 87, categories: ["Plumber", "Toilet Repair"] },
  ],
  dentist: [
    { name: "Bright Smile Dental", phone: "(512) 555-0201", email: "info@brightsmile.com", rating: 4.9, reviewCount: 523, categories: ["Dentist", "Cosmetic Dentistry"] },
    { name: "Family Dental Care", phone: "(512) 555-0202", rating: 4.7, reviewCount: 312, categories: ["Dentist", "Family Dentistry"] },
    { name: "Austin Dental Associates", phone: "(512) 555-0203", website: "https://austindental.com", rating: 4.8, reviewCount: 445, categories: ["Dentist"] },
    { name: "Gentle Touch Dentistry", phone: "(512) 555-0204", email: "appointments@gentletouch.com", rating: 4.6, reviewCount: 198, categories: ["Dentist", "Pediatric"] },
    { name: "Modern Dental Studio", phone: "(512) 555-0205", rating: 4.5, reviewCount: 167, categories: ["Dentist", "Implants"] },
  ],
  restaurant: [
    { name: "The Local Kitchen", phone: "(415) 555-0301", rating: 4.7, reviewCount: 892, categories: ["Restaurant", "American"] },
    { name: "Pasta Paradise", phone: "(415) 555-0302", email: "reservations@pastaparadise.com", rating: 4.5, reviewCount: 567, categories: ["Restaurant", "Italian"] },
    { name: "Golden Dragon", phone: "(415) 555-0303", rating: 4.4, reviewCount: 423, categories: ["Restaurant", "Chinese"] },
    { name: "Taco Fiesta", phone: "(415) 555-0304", website: "https://tacofiesta.com", rating: 4.6, reviewCount: 334, categories: ["Restaurant", "Mexican"] },
    { name: "Sushi Wave", phone: "(415) 555-0305", rating: 4.8, reviewCount: 678, categories: ["Restaurant", "Japanese"] },
    { name: "The Burger Joint", phone: "(415) 555-0306", rating: 4.3, reviewCount: 445, categories: ["Restaurant", "Burgers"] },
  ],
  lawyer: [
    { name: "Smith & Associates Law", phone: "(212) 555-0401", email: "info@smithlaw.com", rating: 4.8, reviewCount: 156, categories: ["Lawyer", "Personal Injury"] },
    { name: "Legal Eagles NYC", phone: "(212) 555-0402", website: "https://legaleagles.com", rating: 4.6, reviewCount: 234, categories: ["Lawyer", "Criminal Defense"] },
    { name: "Manhattan Family Law", phone: "(212) 555-0403", rating: 4.7, reviewCount: 189, categories: ["Lawyer", "Family Law"] },
    { name: "Corporate Counsel Group", phone: "(212) 555-0404", email: "contact@ccgroup.com", rating: 4.5, reviewCount: 98, categories: ["Lawyer", "Business Law"] },
  ],
  default: [
    { name: "ABC Services", phone: "(555) 555-0001", rating: 4.5, reviewCount: 123, categories: ["Professional Services"] },
    { name: "Quality Solutions Inc", phone: "(555) 555-0002", email: "info@qualitysolutions.com", rating: 4.3, reviewCount: 87, categories: ["Professional Services"] },
    { name: "Premier Business Group", phone: "(555) 555-0003", website: "https://premierbiz.com", rating: 4.6, reviewCount: 234, categories: ["Professional Services"] },
    { name: "Trusted Local Pros", phone: "(555) 555-0004", rating: 4.4, reviewCount: 156, categories: ["Professional Services"] },
  ],
};

const CITIES: Record<string, { state: string; zip: string }> = {
  "miami": { state: "FL", zip: "33101" },
  "austin": { state: "TX", zip: "78701" },
  "nyc": { state: "NY", zip: "10001" },
  "new york": { state: "NY", zip: "10001" },
  "san francisco": { state: "CA", zip: "94102" },
  "sf": { state: "CA", zip: "94102" },
  "los angeles": { state: "CA", zip: "90001" },
  "la": { state: "CA", zip: "90001" },
  "chicago": { state: "IL", zip: "60601" },
  "houston": { state: "TX", zip: "77001" },
  "phoenix": { state: "AZ", zip: "85001" },
  "seattle": { state: "WA", zip: "98101" },
  "denver": { state: "CO", zip: "80201" },
  "boston": { state: "MA", zip: "02101" },
  "atlanta": { state: "GA", zip: "30301" },
};

const STREET_NAMES = [
  "Main St", "Oak Ave", "Park Blvd", "First St", "Market St", 
  "Broadway", "Washington Ave", "Lincoln Rd", "Commerce Dr", "Center St"
];

class DemoAgent extends BaseAgent {
  constructor() {
    super('demo', 'demo.local');
  }

  canHandle(source: RankedSource): boolean {
    // Handle all sources in demo mode
    return Deno.env.get('DEMO_MODE') === 'true';
  }

  async scrape(source: RankedSource, query: ParsedQuery): Promise<BusinessLead[]> {
    // Simulate network delay
    await new Promise(resolve => setTimeout(resolve, 200 + Math.random() * 300));

    // Determine industry from query
    const industry = this.detectIndustry(query.industry || query.rawQuery);
    const mockData = MOCK_BUSINESSES[industry] || MOCK_BUSINESSES.default;

    // Get city info
    const cityKey = (query.location.city || '').toLowerCase();
    const cityInfo = CITIES[cityKey] || { state: query.location.state || 'CA', zip: '90001' };
    const city = query.location.city || 'Los Angeles';

    // Generate leads
    const leads: BusinessLead[] = mockData.slice(0, 3 + Math.floor(Math.random() * 3)).map((mock, idx) => ({
      id: this.generateLeadId(source.domain, `${industry}-${idx}-${Date.now()}`),
      name: mock.name || 'Unknown Business',
      phone: mock.phone,
      email: mock.email,
      website: mock.website,
      address: `${100 + idx * 100} ${STREET_NAMES[idx % STREET_NAMES.length]}`,
      city,
      state: cityInfo.state,
      zip: cityInfo.zip,
      rating: mock.rating,
      reviewCount: mock.reviewCount,
      categories: mock.categories || [industry],
      source: source.name,
      sourceUrl: source.url,
      confidence: 0.7 + Math.random() * 0.25,
      extractedAt: new Date(),
    }));

    this.logger.info('Demo agent generated leads', { 
      count: leads.length, 
      industry,
      source: source.name 
    });

    return leads;
  }

  private detectIndustry(query: string): string {
    const q = query.toLowerCase();
    if (q.includes('plumb') || q.includes('pipe') || q.includes('drain')) return 'plumber';
    if (q.includes('dent') || q.includes('tooth') || q.includes('oral')) return 'dentist';
    if (q.includes('restaurant') || q.includes('food') || q.includes('eat')) return 'restaurant';
    if (q.includes('lawyer') || q.includes('attorney') || q.includes('legal')) return 'lawyer';
    return 'default';
  }
}

// Register demo agent (will only activate if DEMO_MODE=true)
agentRegistry.register(new DemoAgent());

export { DemoAgent };
