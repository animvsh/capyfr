/**
 * Source Router
 * 
 * Deterministic source prioritization and selection.
 * Routes queries to the most appropriate sources based on requirements.
 */

import type {
  SourceConfig,
  SourceName,
  SourceTier,
  SearchRequirements,
  SearchBudget,
  TargetType,
  DataNeed,
} from './types.ts';

import { SOURCE_CONFIGS } from './types.ts';

// ============= Source Scoring =============

interface SourceScore {
  source: SourceConfig;
  score: number;
  reasons: string[];
}

// ============= Source Router Class =============

export class SourceRouter {
  private availableSources: Map<SourceName, SourceConfig>;

  constructor() {
    // Initialize with all enabled sources
    this.availableSources = new Map();
    
    for (const [name, config] of Object.entries(SOURCE_CONFIGS)) {
      if (config.enabled) {
        this.availableSources.set(name as SourceName, config);
      }
    }
  }

  /**
   * Select and prioritize sources for the given requirements
   */
  selectSources(
    requirements: SearchRequirements,
    budget: SearchBudget
  ): SourceConfig[] {
    // Score all available sources
    const scores: SourceScore[] = [];
    
    for (const config of this.availableSources.values()) {
      const score = this.scoreSource(config, requirements);
      if (score.score > 0) {
        scores.push(score);
      }
    }
    
    // Sort by score (descending), then by tier (ascending), then by priority
    scores.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.source.tier !== b.source.tier) return a.source.tier - b.source.tier;
      return a.source.priority - b.source.priority;
    });
    
    // Select top sources within budget
    const selected: SourceConfig[] = [];
    let totalCost = 0;
    
    for (const { source } of scores) {
      if (selected.length >= budget.maxSources) break;
      
      // Estimate cost for this source
      const estimatedHits = this.estimateHits(source, requirements);
      const sourceCost = estimatedHits * source.costPerHit;
      
      if (totalCost + sourceCost <= budget.maxCost) {
        selected.push(source);
        totalCost += sourceCost;
      }
    }
    
    return selected;
  }

  /**
   * Get the priority order for sources (used by executor)
   */
  getPriorityOrder(
    sources: SourceConfig[],
    requirements: SearchRequirements
  ): SourceConfig[] {
    // Re-score and sort for execution order
    const scored = sources.map(source => ({
      source,
      score: this.scoreSource(source, requirements).score,
    }));
    
    scored.sort((a, b) => b.score - a.score);
    
    return scored.map(s => s.source);
  }

  /**
   * Get recommended sources for a specific data need
   */
  getSourcesForDataNeed(need: DataNeed): SourceName[] {
    const recommendations: Record<DataNeed, SourceName[]> = {
      email: ['apollo', 'clado', 'rocketreach', 'pdl'],
      phone: ['google_maps', 'yelp', 'yellow_pages', 'apollo'],
      linkedin: ['linkedin', 'apollo', 'rocketreach'],
      title: ['apollo', 'linkedin', 'rocketreach', 'pdl'],
      company: ['apollo', 'linkedin', 'crunchbase', 'pdl'],
      address: ['google_maps', 'yelp', 'yellow_pages', 'business_registry'],
    };
    
    return recommendations[need] || [];
  }

  /**
   * Check if a source is available
   */
  isAvailable(name: SourceName): boolean {
    return this.availableSources.has(name);
  }

  /**
   * Get a source configuration
   */
  getSource(name: SourceName): SourceConfig | undefined {
    return this.availableSources.get(name);
  }

  /**
   * Disable a source (e.g., if API key missing)
   */
  disableSource(name: SourceName): void {
    const source = this.availableSources.get(name);
    if (source) {
      this.availableSources.delete(name);
    }
  }

  /**
   * Enable a source
   */
  enableSource(name: SourceName, config?: Partial<SourceConfig>): void {
    const baseConfig = SOURCE_CONFIGS[name];
    if (baseConfig) {
      this.availableSources.set(name, { ...baseConfig, ...config, enabled: true });
    }
  }

  // ============= Private Methods =============

  private scoreSource(
    source: SourceConfig,
    requirements: SearchRequirements
  ): SourceScore {
    let score = 0;
    const reasons: string[] = [];
    
    // Target type match (40 points max)
    if (source.bestFor.includes(requirements.targetType)) {
      score += 40;
      reasons.push(`Matches target type: ${requirements.targetType}`);
    } else if (source.bestFor.includes('both')) {
      score += 20;
      reasons.push('Supports mixed targets');
    }
    
    // Data need coverage (30 points max)
    const dataNeedScore = this.scoreDataNeeds(source, requirements.dataNeeds);
    score += dataNeedScore.score;
    reasons.push(...dataNeedScore.reasons);
    
    // Tier bonus (20 points max - lower tier = higher score)
    const tierBonus = (5 - source.tier) * 5;
    score += tierBonus;
    reasons.push(`Tier ${source.tier} bonus: +${tierBonus}`);
    
    // Cost efficiency (10 points max)
    if (source.costPerHit === 0) {
      score += 10;
      reasons.push('Free source');
    } else if (source.costPerHit < 5) {
      score += 7;
      reasons.push('Low cost');
    } else if (source.costPerHit < 10) {
      score += 4;
      reasons.push('Medium cost');
    }
    
    // Industry-specific bonuses
    if (requirements.industries && requirements.industries.length > 0) {
      const industryScore = this.scoreIndustryMatch(source, requirements.industries);
      score += industryScore.score;
      reasons.push(...industryScore.reasons);
    }
    
    return { source, score, reasons };
  }

  private scoreDataNeeds(
    source: SourceConfig,
    needs: DataNeed[]
  ): { score: number; reasons: string[] } {
    let score = 0;
    const reasons: string[] = [];
    
    for (const need of needs) {
      const recommendedSources = this.getSourcesForDataNeed(need);
      
      if (recommendedSources.includes(source.name)) {
        const position = recommendedSources.indexOf(source.name);
        const pointsForPosition = Math.max(0, 10 - position * 2);
        score += pointsForPosition;
        reasons.push(`Good for ${need}: +${pointsForPosition}`);
      }
    }
    
    // Cap at 30 points
    return { score: Math.min(30, score), reasons };
  }

  private scoreIndustryMatch(
    source: SourceConfig,
    industries: string[]
  ): { score: number; reasons: string[] } {
    const industrySourceMap: Record<string, SourceName[]> = {
      'technology': ['apollo', 'linkedin', 'crunchbase'],
      'startups': ['crunchbase', 'apollo', 'linkedin'],
      'restaurants': ['yelp', 'google_maps', 'yellow_pages'],
      'healthcare': ['apollo', 'linkedin', 'yellow_pages'],
      'real estate': ['apollo', 'linkedin', 'business_registry'],
      'legal': ['apollo', 'linkedin', 'yellow_pages'],
      'financial services': ['apollo', 'linkedin', 'crunchbase'],
      'retail': ['yelp', 'google_maps', 'yellow_pages'],
      'hospitality': ['yelp', 'google_maps', 'yellow_pages'],
      'consulting': ['apollo', 'linkedin'],
      'manufacturing': ['apollo', 'linkedin', 'business_registry'],
    };
    
    let score = 0;
    const reasons: string[] = [];
    
    for (const industry of industries) {
      const lowerIndustry = industry.toLowerCase();
      const recommendedSources = industrySourceMap[lowerIndustry];
      
      if (recommendedSources && recommendedSources.includes(source.name)) {
        score += 10;
        reasons.push(`Recommended for ${industry}`);
      }
    }
    
    return { score: Math.min(20, score), reasons };
  }

  private estimateHits(
    source: SourceConfig,
    requirements: SearchRequirements
  ): number {
    // Base estimate
    let hits = 20;
    
    // Adjust based on location specificity
    if (requirements.locations && requirements.locations.length > 0) {
      const loc = requirements.locations[0];
      if (loc.city) {
        hits = 15; // More targeted
      } else if (loc.state) {
        hits = 25; // Broader search
      }
    }
    
    // Adjust based on role specificity
    if (requirements.roles && requirements.roles.length > 0) {
      hits = Math.min(hits, 20);
    }
    
    return hits;
  }
}

// ============= Utility Functions =============

/**
 * Get the default source priority order
 */
export function getDefaultPriorityOrder(): SourceName[] {
  return [
    'apollo',
    'clado', 
    'rocketreach',
    'pdl',
    'linkedin',
    'crunchbase',
    'business_registry',
    'google_maps',
    'yelp',
    'yellow_pages',
    'website',
    'web_search',
    'conference',
  ];
}

/**
 * Get sources by tier
 */
export function getSourcesByTier(tier: SourceTier): SourceConfig[] {
  return Object.values(SOURCE_CONFIGS).filter(s => s.tier === tier);
}

/**
 * Get all enabled sources
 */
export function getEnabledSources(): SourceConfig[] {
  return Object.values(SOURCE_CONFIGS).filter(s => s.enabled);
}

export default SourceRouter;
