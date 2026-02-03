/**
 * Search Planner
 * 
 * Pre-execution planning phase that analyzes queries and builds optimal search plans.
 * Plans BEFORE any tool execution to ensure efficient, targeted searches.
 */

import type {
  SearchPlan,
  SearchPhase,
  SearchBudget,
  SearchRequirements,
  ParsedQuery,
  QueryIntent,
  SourceConfig,
  SourceName,
  SourceTier,
  CancellationToken,
  Location,
  TargetType,
  DataNeed,
} from './types.ts';

import { SOURCE_CONFIGS } from './types.ts';
import { SourceRouter } from './source-router.ts';

// ============= Query Parser =============

const ROLE_PATTERNS = [
  'ceo', 'cto', 'cfo', 'coo', 'cmo', 'cio', 'chro', 'cpo',
  'founder', 'co-founder', 'cofounder',
  'owner', 'owners', 'president', 'director', 'directors',
  'vp', 'vice president',
  'head of', 'manager', 'lead',
  'engineer', 'developer', 'architect',
  'sales', 'marketing', 'operations',
  'partner', 'principal', 'managing director',
];

const INDUSTRY_PATTERNS: Record<string, string> = {
  'tech': 'technology',
  'ai': 'artificial intelligence',
  'saas': 'software as a service',
  'startup': 'startups',
  'startups': 'startups',
  'healthcare': 'healthcare',
  'health': 'healthcare',
  'fintech': 'financial technology',
  'edtech': 'education technology',
  'ecommerce': 'e-commerce',
  'e-commerce': 'e-commerce',
  'retail': 'retail',
  'restaurant': 'restaurants',
  'restaurants': 'restaurants',
  'real estate': 'real estate',
  'realestate': 'real estate',
  'construction': 'construction',
  'manufacturing': 'manufacturing',
  'consulting': 'consulting',
  'marketing': 'marketing',
  'legal': 'legal',
  'law': 'legal',
  'accounting': 'accounting',
  'finance': 'financial services',
  'insurance': 'insurance',
  'automotive': 'automotive',
  'logistics': 'logistics',
  'hospitality': 'hospitality',
  'hotel': 'hospitality',
  'hotels': 'hospitality',
};

const STATE_ABBREVIATIONS: Record<string, string> = {
  'alabama': 'AL', 'alaska': 'AK', 'arizona': 'AZ', 'arkansas': 'AR',
  'california': 'CA', 'colorado': 'CO', 'connecticut': 'CT', 'delaware': 'DE',
  'florida': 'FL', 'georgia': 'GA', 'hawaii': 'HI', 'idaho': 'ID',
  'illinois': 'IL', 'indiana': 'IN', 'iowa': 'IA', 'kansas': 'KS',
  'kentucky': 'KY', 'louisiana': 'LA', 'maine': 'ME', 'maryland': 'MD',
  'massachusetts': 'MA', 'michigan': 'MI', 'minnesota': 'MN', 'mississippi': 'MS',
  'missouri': 'MO', 'montana': 'MT', 'nebraska': 'NE', 'nevada': 'NV',
  'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
  'north carolina': 'NC', 'north dakota': 'ND', 'ohio': 'OH', 'oklahoma': 'OK',
  'oregon': 'OR', 'pennsylvania': 'PA', 'rhode island': 'RI', 'south carolina': 'SC',
  'south dakota': 'SD', 'tennessee': 'TN', 'texas': 'TX', 'utah': 'UT',
  'vermont': 'VT', 'virginia': 'VA', 'washington': 'WA', 'west virginia': 'WV',
  'wisconsin': 'WI', 'wyoming': 'WY',
};

// ============= Search Planner Class =============

export class SearchPlanner {
  private router: SourceRouter;

  constructor() {
    this.router = new SourceRouter();
  }

  /**
   * Create a comprehensive search plan for a query
   */
  async createPlan(
    query: string,
    budget: SearchBudget,
    token: CancellationToken
  ): Promise<SearchPlan> {
    token.throwIfAborted();
    
    // Step 1: Parse the query
    const parsed = this.parseQuery(query);
    
    token.throwIfAborted();
    
    // Step 2: Determine requirements
    const requirements = this.extractRequirements(parsed);
    
    // Step 3: Select and prioritize sources
    const sources = this.router.selectSources(requirements, budget);
    
    // Step 4: Organize into phases
    const phases = this.buildPhases(sources, requirements, budget);
    
    // Step 5: Calculate estimates
    const estimatedTimeMs = this.estimateTime(phases);
    const confidenceTarget = this.calculateConfidenceTarget(requirements);
    
    return {
      id: `plan_${Date.now()}`,
      query,
      intent: parsed.intent,
      requirements,
      phases,
      budget,
      confidenceTarget,
      estimatedTimeMs,
      createdAt: new Date(),
    };
  }

  // ============= Query Parsing =============

  private parseQuery(query: string): ParsedQuery {
    const lower = query.toLowerCase();
    
    // Determine intent
    const intent = this.determineIntent(lower);
    
    // Extract role
    const role = this.extractRole(lower);
    
    // Extract industry/business type
    const industry = this.extractIndustry(lower);
    const businessType = this.extractBusinessType(lower);
    
    // Extract location
    const location = this.extractLocation(query);
    
    // Extract modifiers
    const modifiers = this.extractModifiers(lower);
    
    return {
      intent,
      role,
      businessType,
      industry,
      location,
      modifiers,
      rawQuery: query,
    };
  }

  private determineIntent(query: string): QueryIntent {
    // Find owners
    if (query.includes('owner') || query.includes('owners')) {
      return 'find_owners';
    }
    
    // Find by role
    for (const role of ROLE_PATTERNS) {
      if (query.includes(role)) {
        return 'find_by_role';
      }
    }
    
    // Discover people
    if (
      query.includes('people') ||
      query.includes('contacts') ||
      query.includes('decision makers') ||
      query.includes('executives')
    ) {
      return 'discover_people';
    }
    
    // Discover businesses
    if (
      query.includes('businesses') ||
      query.includes('companies') ||
      query.includes('business') ||
      query.includes('company') ||
      query.includes('shops') ||
      query.includes('stores')
    ) {
      return 'discover_businesses';
    }
    
    // Check for enrichment keywords
    if (
      query.includes('enrich') ||
      query.includes('email for') ||
      query.includes('contact info')
    ) {
      return 'enrich_leads';
    }
    
    return 'general_search';
  }

  private extractRole(query: string): string | undefined {
    for (const pattern of ROLE_PATTERNS) {
      if (query.includes(pattern)) {
        return pattern;
      }
    }
    return undefined;
  }

  private extractIndustry(query: string): string | undefined {
    for (const [key, value] of Object.entries(INDUSTRY_PATTERNS)) {
      if (query.includes(key)) {
        return value;
      }
    }
    return undefined;
  }

  private extractBusinessType(query: string): string | undefined {
    // Common business type patterns
    const businessTypes = [
      'restaurant', 'restaurants',
      'coffee shop', 'coffee shops', 'cafe', 'cafes',
      'gym', 'gyms', 'fitness center',
      'salon', 'salons', 'barbershop', 'barbershops',
      'dentist', 'dental', 'clinic', 'clinics',
      'law firm', 'law firms', 'attorney',
      'accounting firm', 'cpa',
      'plumber', 'plumbers', 'plumbing',
      'electrician', 'electricians',
      'contractor', 'contractors',
      'agency', 'agencies',
    ];
    
    for (const type of businessTypes) {
      if (query.includes(type)) {
        return type;
      }
    }
    
    return undefined;
  }

  private extractLocation(query: string): Location | undefined {
    // Try to match "in [City], [State]" or "in [City] [State]"
    const patterns = [
      /(?:in|at|near|from)\s+([A-Za-z\s]+),\s*([A-Z]{2})/i,
      /(?:in|at|near|from)\s+([A-Za-z\s]+)\s+([A-Z]{2})\b/i,
      /(?:in|at|near|from)\s+([A-Za-z\s]+)(?:\s|$)/i,
    ];
    
    for (const pattern of patterns) {
      const match = query.match(pattern);
      if (match) {
        const city = match[1]?.trim();
        let state = match[2]?.toUpperCase();
        
        // Check if "city" is actually a state name
        if (!state && city) {
          const lowerCity = city.toLowerCase();
          if (STATE_ABBREVIATIONS[lowerCity]) {
            return { state: STATE_ABBREVIATIONS[lowerCity], country: 'US' };
          }
        }
        
        if (city) {
          return {
            city,
            state: state || undefined,
            country: 'US', // Default to US
          };
        }
      }
    }
    
    return undefined;
  }

  private extractModifiers(query: string): string[] {
    const modifiers: string[] = [];
    
    // Size modifiers
    if (query.includes('small') || query.includes('local')) {
      modifiers.push('small');
    }
    if (query.includes('enterprise') || query.includes('large')) {
      modifiers.push('enterprise');
    }
    if (query.includes('startup') || query.includes('early stage')) {
      modifiers.push('startup');
    }
    
    // Quality modifiers
    if (query.includes('top') || query.includes('best')) {
      modifiers.push('top_rated');
    }
    if (query.includes('verified') || query.includes('confirmed')) {
      modifiers.push('verified');
    }
    
    // Urgency modifiers
    if (query.includes('quick') || query.includes('fast')) {
      modifiers.push('quick');
    }
    
    return modifiers;
  }

  // ============= Requirements Extraction =============

  private extractRequirements(parsed: ParsedQuery): SearchRequirements {
    // Determine target type
    let targetType: TargetType = 'both';
    if (parsed.intent === 'discover_businesses') {
      targetType = 'business';
    } else if (
      parsed.intent === 'discover_people' ||
      parsed.intent === 'find_by_role'
    ) {
      targetType = 'person';
    } else if (parsed.intent === 'find_owners') {
      targetType = 'both'; // Need both business and owner info
    }
    
    // Determine data needs based on intent
    const dataNeeds: DataNeed[] = ['email']; // Always want email
    
    if (parsed.intent === 'discover_businesses') {
      dataNeeds.push('phone', 'address');
    } else {
      dataNeeds.push('linkedin', 'title', 'company');
    }
    
    if (parsed.modifiers.includes('verified')) {
      // Prioritize verified sources
    }
    
    // Build requirements
    return {
      targetType,
      roles: parsed.role ? [parsed.role] : undefined,
      industries: parsed.industry ? [parsed.industry] : undefined,
      locations: parsed.location ? [parsed.location] : undefined,
      companySize: this.determineCompanySize(parsed.modifiers),
      dataNeeds,
      keywords: parsed.businessType ? [parsed.businessType] : undefined,
    };
  }

  private determineCompanySize(modifiers: string[]): 'startup' | 'smb' | 'enterprise' | 'any' {
    if (modifiers.includes('startup')) return 'startup';
    if (modifiers.includes('enterprise')) return 'enterprise';
    if (modifiers.includes('small')) return 'smb';
    return 'any';
  }

  // ============= Phase Building =============

  private buildPhases(
    sources: SourceConfig[],
    requirements: SearchRequirements,
    budget: SearchBudget
  ): SearchPhase[] {
    const phases: SearchPhase[] = [];
    
    // Group sources by tier
    const byTier = new Map<SourceTier, SourceConfig[]>();
    for (const source of sources) {
      const tier = byTier.get(source.tier) || [];
      tier.push(source);
      byTier.set(source.tier, tier);
    }
    
    // Create phases for each tier
    const tiers: SourceTier[] = [1, 2, 3, 4];
    let phaseNum = 0;
    
    for (const tier of tiers) {
      const tierSources = byTier.get(tier);
      if (!tierSources || tierSources.length === 0) continue;
      
      phaseNum++;
      
      // Calculate parallelism based on tier
      const parallelism = tier === 1 ? 2 : tier === 2 ? 2 : 3;
      
      // Estimate leads and confidence
      const expectedLeads = this.estimateLeadsForTier(tier, tierSources, requirements);
      const expectedConfidence = this.estimateConfidenceForTier(tier);
      
      phases.push({
        id: `phase_${phaseNum}`,
        tier,
        sources: tierSources,
        parallelism,
        expectedLeads,
        expectedConfidence,
        dependsOn: phaseNum > 1 ? [`phase_${phaseNum - 1}`] : undefined,
      });
      
      // Check if we've hit the source limit
      const totalSources = phases.reduce((sum, p) => sum + p.sources.length, 0);
      if (totalSources >= budget.maxSources) break;
    }
    
    return phases;
  }

  private estimateLeadsForTier(
    tier: SourceTier,
    sources: SourceConfig[],
    requirements: SearchRequirements
  ): number {
    // Base estimates per source
    const baseLeads: Record<SourceTier, number> = {
      1: 15, // Premium sources return quality leads
      2: 20, // Structured sources return more but less enriched
      3: 25, // Directories return many basic leads
      4: 10, // Scraping is hit or miss
    };
    
    let estimate = sources.length * baseLeads[tier];
    
    // Adjust for location specificity
    if (requirements.locations && requirements.locations.length > 0) {
      const loc = requirements.locations[0];
      if (loc.city) {
        estimate = Math.floor(estimate * 0.5); // City-specific = fewer leads
      }
    }
    
    // Adjust for role specificity
    if (requirements.roles && requirements.roles.length > 0) {
      estimate = Math.floor(estimate * 0.7); // Role filter = fewer leads
    }
    
    return Math.max(5, estimate);
  }

  private estimateConfidenceForTier(tier: SourceTier): number {
    const confidenceByTier: Record<SourceTier, number> = {
      1: 0.85,
      2: 0.70,
      3: 0.55,
      4: 0.40,
    };
    return confidenceByTier[tier];
  }

  // ============= Estimates =============

  private estimateTime(phases: SearchPhase[]): number {
    let totalMs = 0;
    
    for (const phase of phases) {
      // Base time per source: 2-5 seconds
      const timePerSource: Record<SourceTier, number> = {
        1: 3000, // API calls are fast
        2: 4000, // Some scraping involved
        3: 3000, // Fast APIs
        4: 5000, // Scraping takes longer
      };
      
      const sourceTime = timePerSource[phase.tier] || 3000;
      const phaseSources = phase.sources.length;
      const batches = Math.ceil(phaseSources / phase.parallelism);
      
      totalMs += batches * sourceTime;
    }
    
    // Add overhead for planning and confidence calculation
    totalMs += 500;
    
    return totalMs;
  }

  private calculateConfidenceTarget(requirements: SearchRequirements): number {
    // Base target
    let target = 0.75;
    
    // Adjust based on data needs
    if (requirements.dataNeeds.includes('email')) {
      target = Math.max(target, 0.70);
    }
    
    // If they want verified contacts, higher bar
    if (requirements.companySize === 'enterprise') {
      target = Math.max(target, 0.80);
    }
    
    return target;
  }
}

export default SearchPlanner;
