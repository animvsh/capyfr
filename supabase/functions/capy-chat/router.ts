/**
 * Router - Routes chat requests to the appropriate handler
 */

import type { ChatRequest, ChatMessage, StreamEvent, StatusType } from './types.ts';
import { CapyBrain } from './brain/reasoning-loop.ts';
import { parseQuery, getIntentDescription } from './intents.ts';

// ============= Router =============

export interface RouterResponse {
  success: boolean;
  message?: string;
  data?: unknown;
  error?: string;
}

/**
 * Route a chat request and return a response
 */
export async function routeRequest(request: ChatRequest): Promise<RouterResponse> {
  const { message, userId, sessionId } = request;
  
  // Parse the query to determine intent
  const parsed = parseQuery(message);
  
  // Check if this is a discovery/prospecting query
  if (isDiscoveryIntent(parsed.intent)) {
    // Use the brain for intelligent investigation
    const results = await runInvestigation(message, userId, sessionId);
    return results;
  }
  
  // For non-discovery queries, return a simple response
  return {
    success: true,
    message: `I understood your query as: ${getIntentDescription(parsed.intent)}. For prospecting queries like "find restaurant owners in Austin", I'll investigate multiple sources and find leads for you.`,
  };
}

/**
 * Route a chat request with streaming
 */
export async function* routeRequestStreaming(
  request: ChatRequest
): AsyncGenerator<StreamEvent> {
  const { message, userId, sessionId } = request;
  
  // Parse the query to determine intent
  const parsed = parseQuery(message);
  
  yield {
    type: 'status',
    data: { 
      intent: parsed.intent,
      description: getIntentDescription(parsed.intent),
    },
    timestamp: Date.now(),
  };
  
  // Check if this is a discovery/prospecting query
  if (isDiscoveryIntent(parsed.intent)) {
    // Use the brain for intelligent investigation with streaming
    yield* runInvestigationStreaming(message, userId, sessionId);
    return;
  }
  
  // For non-discovery queries, return a simple response
  yield {
    type: 'complete',
    data: {
      message: `I understood your query as: ${getIntentDescription(parsed.intent)}. For prospecting queries like "find restaurant owners in Austin", I'll investigate multiple sources and find leads for you.`,
    },
    timestamp: Date.now(),
  };
}

/**
 * Check if intent requires brain investigation
 */
function isDiscoveryIntent(intent: string): boolean {
  return [
    'discover_businesses',
    'discover_people',
    'find_owners',
    'find_by_role',
    'general_search',
  ].includes(intent);
}

/**
 * Run brain investigation (non-streaming)
 */
async function runInvestigation(
  query: string,
  userId: string,
  sessionId: string
): Promise<RouterResponse> {
  const events: StreamEvent[] = [];
  
  const emit = (type: StatusType, message: string, data?: Record<string, unknown>) => {
    events.push({
      type: type === 'complete' || type === 'error' ? type : 'status',
      data: { type, message, ...data },
      timestamp: Date.now(),
    });
  };
  
  const brain = new CapyBrain(userId, sessionId, emit);
  
  try {
    const results = await brain.investigate(query);
    const parsed = parseQuery(query);
    
    // Return in capyweb-compatible format for frontend compatibility
    return {
      success: results.success,
      data: {
        query: parsed,
        leads: results.leads,
        pagination: {
          total: results.totalFound,
          limit: 50,
          offset: 0,
          hasMore: false,
        },
        metrics: {
          totalFound: results.totalFound,
          afterDedup: results.totalFound,
          sourcesUsed: results.sourcesTried,
          processingTimeMs: results.duration,
        },
        // Also include original capy-chat fields for backwards compatibility
        totalFound: results.totalFound,
        sourcesTried: results.sourcesTried,
        reasoning: results.reasoning,
        duration: results.duration,
        confidence: results.confidence,
        warnings: results.warnings,
        events,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Investigation failed',
      data: { events },
    };
  }
}

/**
 * Run brain investigation with streaming
 */
async function* runInvestigationStreaming(
  query: string,
  userId: string,
  sessionId: string
): AsyncGenerator<StreamEvent> {
  const eventQueue: StreamEvent[] = [];
  let resolveNext: (() => void) | null = null;
  
  const emit = (type: StatusType, message: string, data?: Record<string, unknown>) => {
    const event: StreamEvent = {
      type: type as StreamEvent['type'],
      data: { message, ...data },
      timestamp: Date.now(),
    };
    eventQueue.push(event);
    if (resolveNext) {
      resolveNext();
      resolveNext = null;
    }
  };
  
  const brain = new CapyBrain(userId, sessionId, emit);
  
  // Start investigation in background
  const investigationPromise = brain.investigate(query);
  let completed = false;
  
  investigationPromise.then(results => {
    // Add final results
    eventQueue.push({
      type: 'complete',
      data: {
        leads: results.leads,
        totalFound: results.totalFound,
        sourcesTried: results.sourcesTried,
        reasoning: results.reasoning,
        duration: results.duration,
        confidence: results.confidence,
      },
      timestamp: Date.now(),
    });
    completed = true;
    if (resolveNext) {
      resolveNext();
      resolveNext = null;
    }
  }).catch(error => {
    eventQueue.push({
      type: 'error',
      data: { message: error instanceof Error ? error.message : 'Investigation failed' },
      timestamp: Date.now(),
    });
    completed = true;
    if (resolveNext) {
      resolveNext();
      resolveNext = null;
    }
  });
  
  // Yield events as they come
  while (!completed || eventQueue.length > 0) {
    if (eventQueue.length > 0) {
      const event = eventQueue.shift()!;
      yield event;
      
      // Also yield individual leads as they're found
      if (event.type === 'observing' && event.data) {
        const data = event.data as Record<string, unknown>;
        if (data.count && (data.count as number) > 0) {
          // Lead found event is implicit in observing
        }
      }
    } else if (!completed) {
      // Wait for next event
      await new Promise<void>(resolve => {
        resolveNext = resolve;
        // Timeout to prevent hanging
        setTimeout(resolve, 100);
      });
    }
  }
}

export default {
  routeRequest,
  routeRequestStreaming,
};
