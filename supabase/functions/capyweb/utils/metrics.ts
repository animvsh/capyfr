/**
 * Metrics Collection - Track success rates, latency, and source quality
 */

import type { CapyWebMetrics, SourceMetrics } from '../types/index.ts';
import { createLogger } from './logger.ts';

const logger = createLogger('metrics');

class MetricsCollector {
  private queryMetrics = {
    total: 0,
    successful: 0,
    failed: 0,
    totalLatencyMs: 0,
  };

  private sourceMetrics: Map<string, SourceMetrics> = new Map();
  
  private discoveryMetrics = {
    sourcesDiscovered: 0,
    sourcesScrapped: 0,
    leadsFound: 0,
    leadsAfterDedup: 0,
  };

  private cacheMetrics = {
    hits: 0,
    misses: 0,
  };

  /**
   * Record a query execution
   */
  recordQuery(success: boolean, latencyMs: number): void {
    this.queryMetrics.total++;
    if (success) {
      this.queryMetrics.successful++;
    } else {
      this.queryMetrics.failed++;
    }
    this.queryMetrics.totalLatencyMs += latencyMs;
  }

  /**
   * Record source discovery
   */
  recordDiscovery(count: number): void {
    this.discoveryMetrics.sourcesDiscovered += count;
  }

  /**
   * Record a source request
   */
  recordSourceRequest(
    domain: string, 
    success: boolean, 
    latencyMs: number, 
    leadsFound: number = 0
  ): void {
    let metrics = this.sourceMetrics.get(domain);
    
    if (!metrics) {
      metrics = {
        domain,
        totalRequests: 0,
        successfulRequests: 0,
        failedRequests: 0,
        totalLeads: 0,
        avgLatencyMs: 0,
        consecutiveFailures: 0,
      };
      this.sourceMetrics.set(domain, metrics);
    }

    metrics.totalRequests++;
    metrics.lastRequestAt = new Date();
    
    if (success) {
      metrics.successfulRequests++;
      metrics.totalLeads += leadsFound;
      metrics.consecutiveFailures = 0;
    } else {
      metrics.failedRequests++;
      metrics.consecutiveFailures++;
    }

    // Update rolling average latency
    const totalLatency = metrics.avgLatencyMs * (metrics.totalRequests - 1) + latencyMs;
    metrics.avgLatencyMs = totalLatency / metrics.totalRequests;

    this.discoveryMetrics.sourcesScrapped++;
    this.discoveryMetrics.leadsFound += leadsFound;
  }

  /**
   * Record deduplication results
   */
  recordDeduplication(beforeCount: number, afterCount: number): void {
    this.discoveryMetrics.leadsAfterDedup += afterCount;
    
    logger.debug('Deduplication complete', {
      before: beforeCount,
      after: afterCount,
      removed: beforeCount - afterCount,
      dedupeRate: beforeCount > 0 ? (beforeCount - afterCount) / beforeCount : 0,
    });
  }

  /**
   * Record cache hit/miss
   */
  recordCacheAccess(hit: boolean): void {
    if (hit) {
      this.cacheMetrics.hits++;
    } else {
      this.cacheMetrics.misses++;
    }
  }

  /**
   * Get overall metrics
   */
  getMetrics(): CapyWebMetrics {
    const sourceSuccessRates: Record<string, number> = {};
    
    for (const [domain, metrics] of this.sourceMetrics) {
      sourceSuccessRates[domain] = metrics.totalRequests > 0
        ? metrics.successfulRequests / metrics.totalRequests
        : 0;
    }

    const totalCacheAccesses = this.cacheMetrics.hits + this.cacheMetrics.misses;

    return {
      queriesProcessed: this.queryMetrics.total,
      sourcesDiscovered: this.discoveryMetrics.sourcesDiscovered,
      sourcesScrapped: this.discoveryMetrics.sourcesScrapped,
      leadsFound: this.discoveryMetrics.leadsFound,
      leadsAfterDedup: this.discoveryMetrics.leadsAfterDedup,
      avgLatencyMs: this.queryMetrics.total > 0
        ? this.queryMetrics.totalLatencyMs / this.queryMetrics.total
        : 0,
      errorRate: this.queryMetrics.total > 0
        ? this.queryMetrics.failed / this.queryMetrics.total
        : 0,
      cacheHitRate: totalCacheAccesses > 0
        ? this.cacheMetrics.hits / totalCacheAccesses
        : 0,
      sourceSuccessRates,
    };
  }

  /**
   * Get metrics for a specific source
   */
  getSourceMetrics(domain: string): SourceMetrics | undefined {
    return this.sourceMetrics.get(domain);
  }

  /**
   * Get all source metrics
   */
  getAllSourceMetrics(): SourceMetrics[] {
    return Array.from(this.sourceMetrics.values());
  }

  /**
   * Get sources sorted by success rate
   */
  getTopSources(limit = 10): SourceMetrics[] {
    return this.getAllSourceMetrics()
      .filter(m => m.totalRequests >= 3) // At least 3 requests
      .sort((a, b) => {
        const aRate = a.successfulRequests / a.totalRequests;
        const bRate = b.successfulRequests / b.totalRequests;
        return bRate - aRate;
      })
      .slice(0, limit);
  }

  /**
   * Get failing sources (for alerting)
   */
  getFailingSources(): SourceMetrics[] {
    return this.getAllSourceMetrics()
      .filter(m => m.consecutiveFailures >= 3);
  }

  /**
   * Reset all metrics
   */
  reset(): void {
    this.queryMetrics = {
      total: 0,
      successful: 0,
      failed: 0,
      totalLatencyMs: 0,
    };
    this.sourceMetrics.clear();
    this.discoveryMetrics = {
      sourcesDiscovered: 0,
      sourcesScrapped: 0,
      leadsFound: 0,
      leadsAfterDedup: 0,
    };
    this.cacheMetrics = {
      hits: 0,
      misses: 0,
    };
    logger.info('Metrics reset');
  }

  /**
   * Export metrics as JSON (for logging/monitoring)
   */
  toJSON(): string {
    return JSON.stringify({
      timestamp: new Date().toISOString(),
      metrics: this.getMetrics(),
      sources: this.getAllSourceMetrics(),
      failing: this.getFailingSources(),
    }, null, 2);
  }
}

// Singleton metrics collector
export const metrics = new MetricsCollector();
