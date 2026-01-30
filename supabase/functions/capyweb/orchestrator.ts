/**
 * CapyWeb Orchestrator - The main brain that coordinates all components
 * 
 * Flow: Parse Query → Discover Sources → Rank Sources → Scrape in Parallel → Deduplicate → Return
 */

import type { 
  CapyWebRequest, 
  CapyWebResponse, 
  BusinessLead,
  DeduplicatedLead,
  RankedSource,
  ScrapeResult,
} from './types/index.ts';
import { parseQuery, discoverSources, getKnownSources, rankSources } from './engines/index.ts';
import { agentRegistry, deduplicateLeads } from './agents/index.ts';
import { 
  createLogger, 
  Logger, 
  metrics,
} from './utils/index.ts';

const logger = createLogger('orchestrator');

interface OrchestratorConfig {
  maxSources: number;
  maxResults: number;
  timeout: number;
  scrapeConcurrency: number;
  useDiscovery: boolean;
  minConfidence: number;
}

const DEFAULT_CONFIG: OrchestratorConfig = {
  maxSources: 8,
  maxResults: 100,
  timeout: 60000,
  scrapeConcurrency: 3,
  useDiscovery: true,
  minConfidence: 0.3,
};

/**
 * Scrape sources in parallel with concurrency limit
 */
async function scrapeSourcesParallel(
  sources: RankedSource[],
  query: ReturnType<typeof parseQuery>,
  options: { concurrency: number }
): Promise<ScrapeResult[]> {
  const { concurrency } = options;
  const results: ScrapeResult[] = [];
  
  logger.info('Starting parallel scrape', {
    sources: sources.length,
    concurrency,
  });
  
  // Process in batches to limit concurrency
  for (let i = 0; i < sources.length; i += concurrency) {
    const batch = sources.slice(i, i + concurrency);
    
    const batchPromises = batch.map(async (source) => {
      // Find an agent that can handle this source
      const agent = agentRegistry.findAgent(source);
      
      if (!agent) {
        logger.warn('No agent found for source', { domain: source.domain });
        return {
          source: source.name,
          url: source.url,
          success: false,
          leads: [],
          error: 'No agent available for this source',
          metrics: {
            startTime: new Date(),
            endTime: new Date(),
            durationMs: 0,
            requestCount: 0,
            bytesDownloaded: 0,
            leadsFound: 0,
            pagesScraped: 0,
          },
        } as ScrapeResult;
      }
      
      return agent.execute(source, query);
    });
    
    const batchResults = await Promise.all(batchPromises);
    results.push(...batchResults);
  }
  
  const successful = results.filter(r => r.success);
  const totalLeads = results.reduce((sum, r) => sum + r.leads.length, 0);
  
  logger.info('Parallel scrape complete', {
    sources: sources.length,
    successful: successful.length,
    failed: results.length - successful.length,
    totalLeads,
  });
  
  return results;
}

/**
 * Process a CapyWeb request end-to-end
 */
export async function processQuery(
  request: CapyWebRequest,
  config: Partial<OrchestratorConfig> = {}
): Promise<CapyWebResponse> {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const startTime = Date.now();
  const traceId = crypto.randomUUID().slice(0, 8);
  
  Logger.setGlobalTraceId(traceId);
  
  logger.info('Processing query', {
    query: request.query,
    maxResults: request.maxResults || cfg.maxResults,
    options: request.options,
  });
  
  try {
    // Step 1: Parse the query
    const parsedQuery = await logger.time('parse-query', async () => {
      return parseQuery(request.query);
    });
    
    // Step 2: Discover or get known sources
    let sources: RankedSource[];
    
    if (cfg.useDiscovery) {
      sources = await logger.time('discover-and-rank-sources', async () => {
        const discovered = await discoverSources(parsedQuery);
        
        return rankSources(discovered, parsedQuery, {
          maxSources: request.options?.maxSources || cfg.maxSources,
          prioritizeRichData: true,
        });
      });
    } else {
      // Fallback to known sources
      sources = await logger.time('get-known-sources', async () => {
        const known = getKnownSources(parsedQuery);
        return rankSources(known, parsedQuery, {
          maxSources: cfg.maxSources,
        });
      });
    }
    
    const scrapableSources = sources.filter(s => s.shouldScrape);
    
    if (scrapableSources.length === 0) {
      logger.warn('No scrapable sources found', { query: request.query });
      
      return {
        success: true,
        query: parsedQuery,
        leads: [],
        metrics: {
          totalFound: 0,
          afterDedup: 0,
          sourcesUsed: [],
          processingTimeMs: Date.now() - startTime,
        },
      };
    }
    
    // Step 3: Scrape sources in parallel
    const scrapeResults = await logger.time('scrape-sources', async () => {
      return scrapeSourcesParallel(scrapableSources, parsedQuery, {
        concurrency: cfg.scrapeConcurrency,
      });
    });
    
    // Collect all leads and errors
    const allLeads: BusinessLead[] = [];
    const errors: Array<{ source: string; error: string }> = [];
    
    for (const result of scrapeResults) {
      if (result.success) {
        allLeads.push(...result.leads);
      } else if (result.error) {
        errors.push({
          source: result.source,
          error: result.error,
        });
      }
    }
    
    // Step 4: Deduplicate leads
    const deduplicatedLeads = await logger.time('deduplicate-leads', async () => {
      return deduplicateLeads(allLeads, {
        mergeStrategy: 'best',
      });
    });
    
    // Step 5: Filter and limit results
    let finalLeads: DeduplicatedLead[] = deduplicatedLeads;
    
    // Apply confidence filter
    finalLeads = finalLeads.filter((l: DeduplicatedLead) => l.confidence >= cfg.minConfidence);
    
    // Apply user filters
    if (request.filters) {
      if (request.filters.minRating !== undefined) {
        finalLeads = finalLeads.filter((l: DeduplicatedLead) => (l.rating || 0) >= request.filters!.minRating!);
      }
      if (request.filters.hasEmail) {
        finalLeads = finalLeads.filter((l: DeduplicatedLead) => !!l.email);
      }
      if (request.filters.hasPhone) {
        finalLeads = finalLeads.filter((l: DeduplicatedLead) => !!l.phone);
      }
      if (request.filters.categories && request.filters.categories.length > 0) {
        finalLeads = finalLeads.filter((l: DeduplicatedLead) => 
          l.categories?.some((c: string) => 
            request.filters!.categories!.some((fc: string) => 
              c.toLowerCase().includes(fc.toLowerCase())
            )
          )
        );
      }
    }
    
    // Limit results
    finalLeads = finalLeads.slice(0, request.maxResults || cfg.maxResults);
    
    // Strip raw data if not requested
    if (!request.options?.includeRawData) {
      finalLeads = finalLeads.map(({ rawData: _rawData, ...lead }: DeduplicatedLead) => lead as DeduplicatedLead);
    }
    
    const processingTimeMs = Date.now() - startTime;
    
    // Record metrics
    metrics.recordQuery(true, processingTimeMs);
    
    logger.info('Query complete', {
      query: request.query,
      sourcesScraped: scrapableSources.length,
      totalLeads: allLeads.length,
      afterDedup: deduplicatedLeads.length,
      afterFilters: finalLeads.length,
      errors: errors.length,
      processingTimeMs,
    });
    
    return {
      success: true,
      query: parsedQuery,
      leads: finalLeads,
      metrics: {
        totalFound: allLeads.length,
        afterDedup: deduplicatedLeads.length,
        sourcesUsed: scrapableSources.map(s => s.domain),
        processingTimeMs,
      },
      errors: errors.length > 0 ? errors : undefined,
    };
    
  } catch (error) {
    const processingTimeMs = Date.now() - startTime;
    metrics.recordQuery(false, processingTimeMs);
    
    logger.error('Query failed', error instanceof Error ? error : { error: String(error) });
    
    return {
      success: false,
      query: {
        industry: '',
        businessType: '',
        location: { country: 'US' },
        modifiers: [],
        intent: 'general',
        rawQuery: request.query,
      },
      leads: [],
      metrics: {
        totalFound: 0,
        afterDedup: 0,
        sourcesUsed: [],
        processingTimeMs,
      },
      errors: [{
        source: 'orchestrator',
        error: error instanceof Error ? error.message : String(error),
      }],
    };
  }
}

/**
 * Health check - returns system status
 */
export function healthCheck(): {
  status: 'healthy' | 'degraded' | 'unhealthy';
  metrics: ReturnType<typeof metrics.getMetrics>;
  failingSources: ReturnType<typeof metrics.getFailingSources>;
} {
  const currentMetrics = metrics.getMetrics();
  const failingSources = metrics.getFailingSources();
  
  let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
  
  // Check error rate
  if (currentMetrics.errorRate > 0.5) {
    status = 'unhealthy';
  } else if (currentMetrics.errorRate > 0.2 || failingSources.length > 3) {
    status = 'degraded';
  }
  
  return {
    status,
    metrics: currentMetrics,
    failingSources,
  };
}

/**
 * Get system metrics
 */
export function getMetrics(): ReturnType<typeof metrics.getMetrics> {
  return metrics.getMetrics();
}
