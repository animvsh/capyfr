/**
 * CapyWeb - Intelligent Lead Discovery Platform
 * 
 * Main orchestrator that coordinates:
 * 1. Query parsing
 * 2. Source discovery
 * 3. Source ranking
 * 4. Parallel scraping
 * 5. Result aggregation
 * 6. Response streaming
 */

import type { 
  CapyWebRequest, 
  CapyWebResponse, 
  DeduplicatedLead,
  BusinessLead 
} from './types/index.ts';
import { 
  parseQuery, 
  discoverSources, 
  getKnownSources,
  rankSources, 
  aggregateLeads,
  filterLeads,
  getAggregationStats 
} from './engines/index.ts';
import { executeParallel, executeWithStreaming } from './executor/index.ts';
import { createLogger, metrics, Logger } from './utils/index.ts';
import { 
  corsHeaders, 
  handleCors, 
  errorResponse, 
  parsePagination,
  ErrorCodes 
} from './utils/response.ts';

// Import agents to register them
import './agents/index.ts';

const logger = createLogger('capyweb');

/**
 * Process a lead discovery request
 */
async function processRequest(request: CapyWebRequest): Promise<CapyWebResponse> {
  const startTime = performance.now();
  const traceId = crypto.randomUUID().slice(0, 8);
  Logger.setGlobalTraceId(traceId);
  
  // Parse pagination params with defaults
  const { limit, offset } = parsePagination({
    limit: request.limit ?? request.maxResults,
    offset: request.offset,
  }, { limit: 20, maxLimit: 100 });
  
  logger.info('Processing request', { 
    query: request.query,
    limit,
    offset,
    traceId,
  });

  try {
    // 1. Parse the query
    const parsedQuery = parseQuery(request.query);
    logger.info('Query parsed', { 
      industry: parsedQuery.industry,
      location: parsedQuery.location,
    });

    // 2. Discover sources
    let sources = await discoverSources(parsedQuery);
    
    // Fallback to known sources if discovery fails
    if (sources.length === 0) {
      logger.warn('No sources discovered, using fallback');
      sources = getKnownSources(parsedQuery);
    }

    // 3. Rank sources
    const rankedSources = rankSources(sources, parsedQuery, {
      maxSources: request.options?.maxSources || 10,
      prioritizeRichData: request.filters?.hasEmail || request.filters?.hasPhone,
    });

    logger.info('Sources ranked', { 
      discovered: sources.length,
      selected: rankedSources.length,
    });

    // 4. Execute parallel scraping
    const executionResult = await executeParallel(
      rankedSources,
      parsedQuery,
      {
        concurrency: 5,
        timeout: request.timeout || 30000,
      }
    );

    // 5. Aggregate and deduplicate ALL results first (for accurate total count)
    let allLeads = aggregateLeads(executionResult.leads, {
      sortBy: 'confidence',
      sortOrder: 'desc',
    });

    // 6. Apply filters if specified (before pagination)
    if (request.filters) {
      allLeads = filterLeads(allLeads, {
        minRating: request.filters.minRating,
        hasEmail: request.filters.hasEmail,
        hasPhone: request.filters.hasPhone,
        categories: request.filters.categories,
      });
    }

    // 7. Apply pagination AFTER filtering
    const totalLeads = allLeads.length;
    const paginatedLeads = allLeads.slice(offset, offset + limit);

    const processingTimeMs = Math.round(performance.now() - startTime);
    
    // Record metrics
    metrics.recordQuery(true, processingTimeMs);

    // Build standardized response
    const response: CapyWebResponse = {
      success: true,
      data: {
        query: parsedQuery,
        leads: paginatedLeads,
        pagination: {
          total: totalLeads,
          limit,
          offset,
          hasMore: offset + paginatedLeads.length < totalLeads,
        },
        metrics: {
          totalFound: executionResult.leads.length,
          afterDedup: totalLeads,
          sourcesUsed: rankedSources.map(s => s.name),
          processingTimeMs,
        },
      },
    };

    logger.info('Request completed', {
      query: request.query,
      totalLeads,
      returnedLeads: paginatedLeads.length,
      processingTimeMs,
      traceId,
    });

    return response;

  } catch (error) {
    const processingTimeMs = Math.round(performance.now() - startTime);
    metrics.recordQuery(false, processingTimeMs);
    
    logger.error('Request failed', { 
      error: error instanceof Error ? error.message : String(error),
      traceId,
    });

    return {
      success: false,
      data: {
        query: parseQuery(request.query),
        leads: [],
        pagination: {
          total: 0,
          limit,
          offset,
          hasMore: false,
        },
        metrics: {
          totalFound: 0,
          afterDedup: 0,
          sourcesUsed: [],
          processingTimeMs,
        },
      },
      error: error instanceof Error ? error.message : 'Unknown error',
      code: ErrorCodes.INTERNAL_ERROR,
    };
  }
}

/**
 * Stream results as they're discovered
 */
async function* streamResults(
  request: CapyWebRequest
): AsyncGenerator<StreamChunk> {
  const startTime = performance.now();
  const traceId = crypto.randomUUID().slice(0, 8);
  Logger.setGlobalTraceId(traceId);

  yield { type: 'start', data: { traceId } };

  try {
    // Parse query
    const parsedQuery = parseQuery(request.query);
    yield { type: 'parsed', data: parsedQuery };

    // Discover sources
    let sources = await discoverSources(parsedQuery);
    if (sources.length === 0) {
      sources = getKnownSources(parsedQuery);
    }

    // Rank sources
    const rankedSources = rankSources(sources, parsedQuery, {
      maxSources: request.options?.maxSources || 10,
    });

    yield { 
      type: 'sources', 
      data: { 
        count: rankedSources.length,
        sources: rankedSources.map(s => s.domain),
      } 
    };

    // Stream results from parallel execution
    const allLeads: BusinessLead[] = [];
    
    for await (const event of executeWithStreaming(rankedSources, parsedQuery)) {
      if (event.type === 'lead') {
        allLeads.push(event.data as BusinessLead);
        yield { type: 'lead', data: event.data };
      } else if (event.type === 'source_complete') {
        yield { type: 'progress', data: event.data };
      }
    }

    // Final aggregation
    let leads = aggregateLeads(allLeads, {
      sortBy: 'confidence',
      sortOrder: 'desc',
      limit: request.maxResults,
    });

    if (request.filters) {
      leads = filterLeads(leads, request.filters);
    }

    const processingTimeMs = Math.round(performance.now() - startTime);
    const stats = getAggregationStats(leads);

    yield { 
      type: 'complete', 
      data: { 
        leads,
        stats,
        processingTimeMs,
      } 
    };

  } catch (error) {
    yield { 
      type: 'error', 
      data: { 
        message: error instanceof Error ? error.message : 'Unknown error' 
      } 
    };
  }
}

interface StreamChunk {
  type: 'start' | 'parsed' | 'sources' | 'lead' | 'progress' | 'complete' | 'error';
  data: unknown;
}

/**
 * Create a streaming response
 */
function createStreamingResponse(
  generator: AsyncGenerator<StreamChunk>
): Response {
  const encoder = new TextEncoder();
  
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const chunk of generator) {
          const data = JSON.stringify(chunk);
          controller.enqueue(encoder.encode(`data: ${data}\n\n`));
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      } catch (error) {
        const errorChunk = JSON.stringify({ 
          type: 'error', 
          data: { message: error instanceof Error ? error.message : 'Stream error' } 
        });
        controller.enqueue(encoder.encode(`data: ${errorChunk}\n\n`));
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      ...corsHeaders,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}

/**
 * Main handler
 */
Deno.serve({ port: parseInt(Deno.env.get('PORT') || '4000') }, async (req) => {
  // Handle CORS preflight
  const corsResponse = handleCors(req);
  if (corsResponse) return corsResponse;

  if (req.method !== 'POST') {
    return errorResponse('Method not allowed', 405, ErrorCodes.BAD_REQUEST);
  }

  try {
    const body = await req.json() as CapyWebRequest;
    
    if (!body.query) {
      return errorResponse('Missing query parameter', 400, ErrorCodes.VALIDATION_ERROR);
    }

    // Check for streaming request
    const acceptHeader = req.headers.get('accept') || '';
    if (acceptHeader.includes('text/event-stream')) {
      return createStreamingResponse(streamResults(body));
    }

    // Standard JSON response
    const response = await processRequest(body);
    
    return new Response(
      JSON.stringify(response),
      { 
        status: response.success ? 200 : 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );

  } catch (error) {
    logger.error('Handler error', { error });
    return errorResponse(
      error instanceof Error ? error.message : 'Internal server error',
      500,
      ErrorCodes.INTERNAL_ERROR
    );
  }
});

// Export for testing
export { processRequest, streamResults };
