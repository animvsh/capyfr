/**
 * Confidence Tracker
 * 
 * Confidence scoring with intelligent stop conditions.
 * Prevents over-searching by detecting when we have "enough" quality data.
 */

import type {
  Lead,
  ConfidenceMetrics,
  ConfidenceHistory,
  ConfidencePhase,
  StopCondition,
  SearchRequirements,
} from './types.ts';

// ============= Confidence Weights =============

const CONFIDENCE_WEIGHTS = {
  emailCoverage: 0.25,
  phoneCoverage: 0.15,
  titleMatch: 0.20,
  companyMatch: 0.15,
  sourceAgreement: 0.15,
  freshness: 0.10,
};

// ============= Stop Conditions =============

const DEFAULT_STOP_CONDITIONS: StopCondition[] = [
  {
    name: 'high_confidence',
    check: (metrics) => metrics.overall >= 0.85,
  },
  {
    name: 'sufficient_data',
    check: (metrics, leads) => leads.length >= 50 && metrics.overall >= 0.70,
  },
  {
    name: 'diminishing_returns',
    check: (metrics, leads, history) => {
      if (history.length < 3) return false;
      const last3 = history.slice(-3);
      const improvement = last3[2].metrics.overall - last3[0].metrics.overall;
      return improvement < 0.05 && metrics.overall >= 0.60;
    },
  },
  {
    name: 'plateau_reached',
    check: (_metrics, leads, history) => {
      if (history.length < 4) return false;
      const last4 = history.slice(-4);
      const leadCounts = last4.map(h => h.leadCount);
      const allSame = leadCounts.every(c => c === leadCounts[0]);
      return allSame && leads.length >= 20;
    },
  },
  {
    name: 'quality_threshold',
    check: (metrics, leads) => {
      // If we have high email coverage on enough leads, we can stop
      return metrics.emailCoverage >= 0.80 && leads.length >= 30;
    },
  },
];

// ============= Confidence Tracker Class =============

export class ConfidenceTracker {
  private target: number;
  private stopConditions: StopCondition[];
  private minLeadsToStop: number;
  
  constructor(
    target: number = 0.75,
    stopConditions: StopCondition[] = DEFAULT_STOP_CONDITIONS,
    minLeadsToStop: number = 10
  ) {
    this.target = target;
    this.stopConditions = stopConditions;
    this.minLeadsToStop = minLeadsToStop;
  }

  /**
   * Calculate confidence metrics for current lead set
   */
  calculate(
    leads: Lead[],
    requirements?: SearchRequirements
  ): ConfidenceMetrics {
    if (leads.length === 0) {
      return this.getEmptyMetrics();
    }
    
    const emailCoverage = this.calculateEmailCoverage(leads);
    const phoneCoverage = this.calculatePhoneCoverage(leads);
    const titleMatch = this.calculateTitleMatch(leads, requirements);
    const companyMatch = this.calculateCompanyMatch(leads, requirements);
    const sourceAgreement = this.calculateSourceAgreement(leads);
    const freshness = this.calculateFreshness(leads);
    
    // Calculate weighted overall score
    const overall = 
      emailCoverage * CONFIDENCE_WEIGHTS.emailCoverage +
      phoneCoverage * CONFIDENCE_WEIGHTS.phoneCoverage +
      titleMatch * CONFIDENCE_WEIGHTS.titleMatch +
      companyMatch * CONFIDENCE_WEIGHTS.companyMatch +
      sourceAgreement * CONFIDENCE_WEIGHTS.sourceAgreement +
      freshness * CONFIDENCE_WEIGHTS.freshness;
    
    return {
      emailCoverage,
      phoneCoverage,
      titleMatch,
      companyMatch,
      sourceAgreement,
      freshness,
      overall: Math.min(1, overall),
    };
  }

  /**
   * Check if we should stop searching based on current metrics
   */
  shouldStop(
    metrics: ConfidenceMetrics,
    leads: Lead[],
    history: ConfidenceHistory[]
  ): boolean {
    // Never stop if we don't have minimum leads
    if (leads.length < this.minLeadsToStop) {
      return false;
    }
    
    // Check each stop condition
    for (const condition of this.stopConditions) {
      if (condition.check(metrics, leads, history)) {
        console.log(`[ConfidenceTracker] Stop condition met: ${condition.name}`);
        return true;
      }
    }
    
    return false;
  }

  /**
   * Get the current confidence phase
   */
  getPhase(overall: number): ConfidencePhase {
    if (overall < 0.3) return 'exploring';
    if (overall < 0.6) return 'gathering';
    if (overall < 0.85) return 'refining';
    return 'complete';
  }

  /**
   * Get a human-readable status message
   */
  getStatusMessage(metrics: ConfidenceMetrics, leads: Lead[]): string {
    const phase = this.getPhase(metrics.overall);
    const percentage = Math.round(metrics.overall * 100);
    
    switch (phase) {
      case 'exploring':
        return `Exploring sources (${percentage}% confident, ${leads.length} leads found)`;
      case 'gathering':
        return `Gathering data (${percentage}% confident, ${leads.length} leads)`;
      case 'refining':
        return `Refining results (${percentage}% confident, ${leads.length} leads)`;
      case 'complete':
        return `Search complete (${percentage}% confident, ${leads.length} leads)`;
    }
  }

  /**
   * Estimate remaining work based on current metrics
   */
  estimateRemainingWork(
    metrics: ConfidenceMetrics,
    history: ConfidenceHistory[]
  ): {
    estimatedPhases: number;
    estimatedTimeMs: number;
    bottleneck: string;
  } {
    const gap = this.target - metrics.overall;
    
    if (gap <= 0) {
      return { estimatedPhases: 0, estimatedTimeMs: 0, bottleneck: 'none' };
    }
    
    // Calculate average improvement per phase
    let avgImprovement = 0.15; // Default assumption
    if (history.length >= 2) {
      const improvements: number[] = [];
      for (let i = 1; i < history.length; i++) {
        improvements.push(
          history[i].metrics.overall - history[i - 1].metrics.overall
        );
      }
      avgImprovement = improvements.reduce((a, b) => a + b, 0) / improvements.length;
      avgImprovement = Math.max(0.05, avgImprovement); // Floor at 5%
    }
    
    const estimatedPhases = Math.ceil(gap / avgImprovement);
    const estimatedTimeMs = estimatedPhases * 5000; // ~5s per phase
    
    // Find bottleneck
    const bottleneck = this.findBottleneck(metrics);
    
    return { estimatedPhases, estimatedTimeMs, bottleneck };
  }

  // ============= Private Calculation Methods =============

  private calculateEmailCoverage(leads: Lead[]): number {
    const withEmail = leads.filter(l => l.email).length;
    const verifiedEmails = leads.filter(l => l.emailVerified).length;
    
    // Weight verified emails higher
    const weightedCount = withEmail * 0.7 + verifiedEmails * 0.3;
    return Math.min(1, weightedCount / leads.length);
  }

  private calculatePhoneCoverage(leads: Lead[]): number {
    const withPhone = leads.filter(l => l.phone).length;
    return withPhone / leads.length;
  }

  private calculateTitleMatch(leads: Lead[], requirements?: SearchRequirements): number {
    if (!requirements?.roles || requirements.roles.length === 0) {
      // No specific role required, give full credit
      return 1;
    }
    
    const targetRoles = requirements.roles.map(r => r.toLowerCase());
    
    const matching = leads.filter(lead => {
      if (!lead.title) return false;
      const title = lead.title.toLowerCase();
      return targetRoles.some(role => title.includes(role));
    }).length;
    
    return matching / leads.length;
  }

  private calculateCompanyMatch(leads: Lead[], requirements?: SearchRequirements): number {
    if (!requirements?.industries || requirements.industries.length === 0) {
      // No specific industry required
      return leads.filter(l => l.company).length / leads.length;
    }
    
    // For now, just check if they have company info
    // In a real implementation, we'd validate against industry data
    const withCompany = leads.filter(l => l.company).length;
    return withCompany / leads.length;
  }

  private calculateSourceAgreement(leads: Lead[]): number {
    if (leads.length < 2) return 0;
    
    // Group leads by normalized name
    const byName = new Map<string, Lead[]>();
    for (const lead of leads) {
      const normalized = lead.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const existing = byName.get(normalized) || [];
      existing.push(lead);
      byName.set(normalized, existing);
    }
    
    // Calculate multi-source agreement
    let multiSourceCount = 0;
    for (const group of byName.values()) {
      if (group.length > 1) {
        // Check if sources agree on key fields
        const sources = new Set(group.map(l => l.source));
        if (sources.size > 1) {
          multiSourceCount++;
        }
      }
    }
    
    // Higher score if we have cross-source validation
    return Math.min(1, multiSourceCount / (leads.length * 0.2));
  }

  private calculateFreshness(leads: Lead[]): number {
    const now = Date.now();
    const oneDay = 24 * 60 * 60 * 1000;
    const oneWeek = 7 * oneDay;
    const oneMonth = 30 * oneDay;
    
    let freshnessSum = 0;
    for (const lead of leads) {
      const age = now - lead.extractedAt.getTime();
      
      if (age < oneDay) {
        freshnessSum += 1;
      } else if (age < oneWeek) {
        freshnessSum += 0.9;
      } else if (age < oneMonth) {
        freshnessSum += 0.7;
      } else {
        freshnessSum += 0.5;
      }
    }
    
    return freshnessSum / leads.length;
  }

  private findBottleneck(metrics: ConfidenceMetrics): string {
    const components = [
      { name: 'email_coverage', value: metrics.emailCoverage, weight: CONFIDENCE_WEIGHTS.emailCoverage },
      { name: 'phone_coverage', value: metrics.phoneCoverage, weight: CONFIDENCE_WEIGHTS.phoneCoverage },
      { name: 'title_match', value: metrics.titleMatch, weight: CONFIDENCE_WEIGHTS.titleMatch },
      { name: 'company_match', value: metrics.companyMatch, weight: CONFIDENCE_WEIGHTS.companyMatch },
      { name: 'source_agreement', value: metrics.sourceAgreement, weight: CONFIDENCE_WEIGHTS.sourceAgreement },
    ];
    
    // Find the component with lowest weighted contribution
    let minContribution = Infinity;
    let bottleneck = 'none';
    
    for (const c of components) {
      const contribution = c.value * c.weight;
      if (contribution < minContribution) {
        minContribution = contribution;
        bottleneck = c.name;
      }
    }
    
    return bottleneck;
  }

  private getEmptyMetrics(): ConfidenceMetrics {
    return {
      emailCoverage: 0,
      phoneCoverage: 0,
      titleMatch: 0,
      companyMatch: 0,
      sourceAgreement: 0,
      freshness: 1,
      overall: 0,
    };
  }
}

// ============= Utility Functions =============

/**
 * Create a custom stop condition
 */
export function createStopCondition(
  name: string,
  check: StopCondition['check']
): StopCondition {
  return { name, check };
}

/**
 * Get default stop conditions
 */
export function getDefaultStopConditions(): StopCondition[] {
  return [...DEFAULT_STOP_CONDITIONS];
}

export default ConfidenceTracker;
