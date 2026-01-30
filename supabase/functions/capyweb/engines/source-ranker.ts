/**
 * Source Ranker - Prioritize sources based on multiple factors
 * 
 * Scoring algorithm considers:
 * - Relevance to query (from discovery)
 * - Trust/authority of the source
 * - Data richness (email, phone, etc.)
 * - Scrapability (JS required, anti-bot, etc.)
 * - Historical success rate
 */

import type { DiscoveredSource, RankedSource, ParsedQuery } from '../types/index.ts';
import { createLogger, metrics } from '../utils/index.ts';

const logger = createLogger('source-ranker');

interface RankingWeights {
  relevance: number;
  trust: number;
  richness: number;
  scrapability: number;
  historical: number;
}

const DEFAULT_WEIGHTS: RankingWeights = {
  relevance: 0.30,   // 30% - How well does it match the query?
  trust: 0.25,       // 25% - Domain authority/reputation
  richness: 0.25,    // 25% - Does it have email, phone, etc?
  scrapability: 0.15, // 15% - Can we actually scrape it?
  historical: 0.05,  // 5% - Past success rate
};

// Scrapability difficulty scores
const DIFFICULTY_SCORES: Record<string, number> = {
  'easy': 1.0,
  'medium': 0.7,
  'hard': 0.3,
  'blocked': 0.0,
};

/**
 * Calculate scrapability score
 */
function getScrapabilityScore(source: DiscoveredSource): number {
  const baseScore = DIFFICULTY_SCORES[source.scrapability.estimatedDifficulty] || 0.5;
  
  // Penalties
  let score = baseScore;
  if (source.scrapability.requiresJS) score *= 0.8;
  if (source.scrapability.hasAntiBot) score *= 0.7;
  
  return Math.max(0, Math.min(1, score));
}

/**
 * Get historical success rate for a source
 */
function getHistoricalScore(source: DiscoveredSource): number {
  const sourceMetrics = metrics.getSourceMetrics(source.domain);
  
  if (!sourceMetrics || sourceMetrics.totalRequests < 3) {
    return 0.5; // Neutral for unknown sources
  }
  
  const successRate = sourceMetrics.successfulRequests / sourceMetrics.totalRequests;
  
  // Penalize if too slow
  const latencyPenalty = sourceMetrics.avgLatencyMs > 5000 ? 0.2 : 0;
  
  return Math.max(0, successRate - latencyPenalty);
}

/**
 * Calculate composite score for a source
 */
function calculateScore(
  source: DiscoveredSource,
  weights: RankingWeights
): number {
  const scores = {
    relevance: source.relevanceScore,
    trust: source.trustScore,
    richness: source.richness.richScore,
    scrapability: getScrapabilityScore(source),
    historical: getHistoricalScore(source),
  };
  
  // Weighted sum
  const finalScore = 
    scores.relevance * weights.relevance +
    scores.trust * weights.trust +
    scores.richness * weights.richness +
    scores.scrapability * weights.scrapability +
    scores.historical * weights.historical;
  
  logger.debug('Source scored', {
    domain: source.domain,
    scores,
    finalScore,
  });
  
  return finalScore;
}

/**
 * Determine if a source should be scraped
 */
function shouldScrapeSource(
  source: DiscoveredSource, 
  score: number,
  options: RankingOptions
): { shouldScrape: boolean; skipReason?: string } {
  // Blocked sources
  if (source.scrapability.estimatedDifficulty === 'blocked') {
    return { shouldScrape: false, skipReason: 'Source is blocked' };
  }
  
  // Score threshold
  if (score < options.minScore) {
    return { shouldScrape: false, skipReason: `Score ${score.toFixed(2)} below threshold ${options.minScore}` };
  }
  
  // Check consecutive failures
  const sourceMetrics = metrics.getSourceMetrics(source.domain);
  if (sourceMetrics && sourceMetrics.consecutiveFailures >= 3) {
    return { shouldScrape: false, skipReason: 'Too many consecutive failures' };
  }
  
  return { shouldScrape: true };
}

export interface RankingOptions {
  maxSources: number;
  minScore: number;
  weights?: Partial<RankingWeights>;
  prioritizeRichData: boolean;
  allowHardSources: boolean;
}

const DEFAULT_OPTIONS: RankingOptions = {
  maxSources: 10,
  minScore: 0.3,
  prioritizeRichData: true,
  allowHardSources: false,
};

/**
 * Rank sources and select the best ones for scraping
 */
export function rankSources(
  sources: DiscoveredSource[],
  _query: ParsedQuery,
  options: Partial<RankingOptions> = {}
): RankedSource[] {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const weights = { ...DEFAULT_WEIGHTS, ...(opts.weights || {}) };
  
  logger.info('Ranking sources', {
    totalSources: sources.length,
    maxSources: opts.maxSources,
    minScore: opts.minScore,
  });
  
  // Adjust weights if prioritizing rich data
  if (opts.prioritizeRichData) {
    weights.richness = Math.min(0.4, weights.richness + 0.1);
    weights.relevance = Math.max(0.2, weights.relevance - 0.05);
    weights.historical = Math.max(0, weights.historical - 0.05);
  }
  
  // Filter hard sources if not allowed
  let filteredSources = sources;
  if (!opts.allowHardSources) {
    filteredSources = sources.filter(
      s => s.scrapability.estimatedDifficulty !== 'hard'
    );
  }
  
  // Calculate scores and create ranked sources
  const scored = filteredSources.map(source => {
    const score = calculateScore(source, weights);
    const { shouldScrape, skipReason } = shouldScrapeSource(source, score, opts);
    
    return {
      ...source,
      finalScore: score,
      rank: 0, // Will be assigned after sorting
      shouldScrape,
      skipReason,
    } as RankedSource;
  });
  
  // Sort by score descending
  scored.sort((a, b) => b.finalScore - a.finalScore);
  
  // Assign ranks
  scored.forEach((source, index) => {
    source.rank = index + 1;
  });
  
  // Take top N that should be scraped
  const selected = scored
    .filter(s => s.shouldScrape)
    .slice(0, opts.maxSources);
  
  logger.info('Sources ranked', {
    totalScored: scored.length,
    selected: selected.length,
    skipped: scored.filter(s => !s.shouldScrape).length,
    topSources: selected.slice(0, 3).map(s => ({
      domain: s.domain,
      score: s.finalScore.toFixed(2),
    })),
  });
  
  return selected;
}

/**
 * Re-rank sources based on runtime feedback
 */
export function rerank(
  sources: RankedSource[],
  feedback: Map<string, { success: boolean; leadsFound: number; latencyMs: number }>
): RankedSource[] {
  // Apply feedback to adjust scores
  const adjusted = sources.map(source => {
    const fb = feedback.get(source.domain);
    
    if (!fb) return source;
    
    let adjustment = 0;
    
    // Success/failure adjustment
    if (fb.success) {
      adjustment += 0.1;
      // Bonus for finding leads
      if (fb.leadsFound > 0) {
        adjustment += Math.min(0.1, fb.leadsFound * 0.01);
      }
    } else {
      adjustment -= 0.2;
    }
    
    // Latency adjustment
    if (fb.latencyMs > 5000) {
      adjustment -= 0.05;
    } else if (fb.latencyMs < 1000) {
      adjustment += 0.05;
    }
    
    return {
      ...source,
      finalScore: Math.max(0, Math.min(1, source.finalScore + adjustment)),
    };
  });
  
  // Re-sort and re-rank
  adjusted.sort((a, b) => b.finalScore - a.finalScore);
  adjusted.forEach((source, index) => {
    source.rank = index + 1;
  });
  
  logger.debug('Sources re-ranked with feedback', {
    adjustments: Array.from(feedback.entries()).map(([domain, fb]) => ({
      domain,
      success: fb.success,
      leads: fb.leadsFound,
    })),
  });
  
  return adjusted;
}

/**
 * Suggest additional sources based on current results
 */
export function suggestAdditionalSources(
  currentSources: RankedSource[],
  leadCount: number,
  targetLeads: number
): { needMore: boolean; suggestedCount: number } {
  // If we have enough leads, no need for more sources
  if (leadCount >= targetLeads) {
    return { needMore: false, suggestedCount: 0 };
  }
  
  // Calculate average leads per source
  const avgLeadsPerSource = currentSources.length > 0 
    ? leadCount / currentSources.length 
    : 5; // Assume 5 leads per source if no data
  
  // Calculate how many more sources we might need
  const leadsNeeded = targetLeads - leadCount;
  const sourcesNeeded = Math.ceil(leadsNeeded / Math.max(1, avgLeadsPerSource));
  
  return {
    needMore: sourcesNeeded > 0,
    suggestedCount: Math.min(5, sourcesNeeded), // Cap at 5 additional sources
  };
}
