/**
 * Parallel Executor - Run scraping jobs concurrently with streaming results
 * 
 * Features:
 * - Configurable concurrency
 * - Real-time streaming of results
 * - Automatic timeout handling
 * - Progress tracking
 */

import type { 
  RankedSource, 
  ParsedQuery, 
  ScrapeResult, 
  BusinessLead 
} from '../types/index.ts';
import { agentRegistry } from '../agents/index.ts';
import { createLogger } from '../utils/index.ts';

const logger = createLogger('executor');

export interface ExecutorOptions {
  concurrency: number;       // Max parallel requests
  timeout: number;           // Per-source timeout in ms
  onProgress?: (progress: ExecutorProgress) => void;
  onResult?: (result: ScrapeResult) => void;
  onLead?: (lead: BusinessLead, source: string) => void;
}

export interface ExecutorProgress {
  total: number;
  completed: number;
  successful: number;
  failed: number;
  inProgress: number;
  currentSources: string[];
}

export interface ExecutorResult {
  results: ScrapeResult[];
  leads: BusinessLead[];
  metrics: {
    totalSources: number;
    successfulSources: number;
    failedSources: number;
    totalLeads: number;
    totalDurationMs: number;
    avgLatencyMs: number;
  };
}

const DEFAULT_OPTIONS: ExecutorOptions = {
  concurrency: 5,
  timeout: 30000,
};

/**
 * Execute scraping for multiple sources in parallel
 */
export async function executeParallel(
  sources: RankedSource[],
  query: ParsedQuery,
  options: Partial<ExecutorOptions> = {}
): Promise<ExecutorResult> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const startTime = performance.now();
  
  logger.info('Starting parallel execution', {
    sourceCount: sources.length,
    concurrency: opts.concurrency,
    timeout: opts.timeout,
  });

  const results: ScrapeResult[] = [];
  const allLeads: BusinessLead[] = [];
  const progress: ExecutorProgress = {
    total: sources.length,
    completed: 0,
    successful: 0,
    failed: 0,
    inProgress: 0,
    currentSources: [],
  };

  // Create a queue of sources to process
  const queue = [...sources];
  const inProgress = new Set<string>();

  // Process function for a single source
  async function processSource(source: RankedSource): Promise<ScrapeResult> {
    const agent = agentRegistry.findAgent(source);
    
    if (!agent) {
      logger.warn('No agent found for source', { domain: source.domain });
      return {
        source: source.name,
        url: source.url,
        success: false,
        leads: [],
        error: 'No suitable agent found',
        metrics: {
          startTime: new Date(),
          endTime: new Date(),
          durationMs: 0,
          requestCount: 0,
          bytesDownloaded: 0,
          leadsFound: 0,
          pagesScraped: 0,
        },
      };
    }

    // Add timeout wrapper
    const timeoutPromise = new Promise<ScrapeResult>((_, reject) => {
      setTimeout(() => reject(new Error('Timeout')), opts.timeout);
    });

    try {
      const result = await Promise.race([
        agent.execute(source, query),
        timeoutPromise,
      ]);
      return result;
    } catch (error) {
      return {
        source: source.name,
        url: source.url,
        success: false,
        leads: [],
        error: error instanceof Error ? error.message : 'Unknown error',
        metrics: {
          startTime: new Date(),
          endTime: new Date(),
          durationMs: opts.timeout,
          requestCount: 0,
          bytesDownloaded: 0,
          leadsFound: 0,
          pagesScraped: 0,
        },
      };
    }
  }

  // Worker function
  async function worker(): Promise<void> {
    while (queue.length > 0) {
      const source = queue.shift();
      if (!source) break;

      inProgress.add(source.domain);
      progress.inProgress = inProgress.size;
      progress.currentSources = Array.from(inProgress);
      opts.onProgress?.(progress);

      const result = await processSource(source);
      
      inProgress.delete(source.domain);
      results.push(result);
      progress.completed++;
      progress.inProgress = inProgress.size;
      progress.currentSources = Array.from(inProgress);

      if (result.success) {
        progress.successful++;
        allLeads.push(...result.leads);
        
        // Stream leads as they're found
        for (const lead of result.leads) {
          opts.onLead?.(lead, source.name);
        }
      } else {
        progress.failed++;
      }

      opts.onProgress?.(progress);
      opts.onResult?.(result);
    }
  }

  // Start workers
  const workers = Array(Math.min(opts.concurrency, sources.length))
    .fill(null)
    .map(() => worker());

  await Promise.all(workers);

  const endTime = performance.now();
  const totalDurationMs = Math.round(endTime - startTime);

  const metrics = {
    totalSources: sources.length,
    successfulSources: progress.successful,
    failedSources: progress.failed,
    totalLeads: allLeads.length,
    totalDurationMs,
    avgLatencyMs: results.length > 0
      ? Math.round(results.reduce((sum, r) => sum + r.metrics.durationMs, 0) / results.length)
      : 0,
  };

  logger.info('Parallel execution complete', {
    ...metrics,
    leadSources: [...new Set(allLeads.map(l => l.source))],
  });

  return {
    results,
    leads: allLeads,
    metrics,
  };
}

/**
 * Execute with streaming response
 */
export async function* executeWithStreaming(
  sources: RankedSource[],
  query: ParsedQuery,
  options: Partial<ExecutorOptions> = {}
): AsyncGenerator<StreamEvent> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  
  yield { type: 'start', data: { totalSources: sources.length } };

  const queue = [...sources];
  const results: ScrapeResult[] = [];
  let completed = 0;

  async function processSource(source: RankedSource): Promise<ScrapeResult> {
    const agent = agentRegistry.findAgent(source);
    
    if (!agent) {
      return {
        source: source.name,
        url: source.url,
        success: false,
        leads: [],
        error: 'No suitable agent found',
        metrics: {
          startTime: new Date(),
          endTime: new Date(),
          durationMs: 0,
          requestCount: 0,
          bytesDownloaded: 0,
          leadsFound: 0,
          pagesScraped: 0,
        },
      };
    }

    try {
      const timeoutPromise = new Promise<ScrapeResult>((_, reject) => {
        setTimeout(() => reject(new Error('Timeout')), opts.timeout);
      });
      
      return await Promise.race([
        agent.execute(source, query),
        timeoutPromise,
      ]);
    } catch (error) {
      return {
        source: source.name,
        url: source.url,
        success: false,
        leads: [],
        error: error instanceof Error ? error.message : 'Unknown error',
        metrics: {
          startTime: new Date(),
          endTime: new Date(),
          durationMs: opts.timeout,
          requestCount: 0,
          bytesDownloaded: 0,
          leadsFound: 0,
          pagesScraped: 0,
        },
      };
    }
  }

  // Process in batches
  while (queue.length > 0) {
    const batch = queue.splice(0, opts.concurrency);
    
    yield { 
      type: 'batch_start', 
      data: { sources: batch.map(s => s.domain) } 
    };

    const batchResults = await Promise.all(
      batch.map(source => processSource(source))
    );

    for (const result of batchResults) {
      completed++;
      results.push(result);
      
      yield { 
        type: 'source_complete', 
        data: { 
          source: result.source,
          success: result.success,
          leadsFound: result.leads.length,
          progress: { completed, total: sources.length },
        } 
      };

      // Stream leads
      for (const lead of result.leads) {
        yield { type: 'lead', data: lead };
      }
    }
  }

  yield { 
    type: 'complete', 
    data: { 
      totalLeads: results.reduce((sum, r) => sum + r.leads.length, 0),
      successful: results.filter(r => r.success).length,
      failed: results.filter(r => !r.success).length,
    } 
  };
}

export type StreamEventType = 
  | 'start' 
  | 'batch_start' 
  | 'source_complete' 
  | 'lead' 
  | 'complete';

export interface StreamEvent {
  type: StreamEventType;
  data: unknown;
}
