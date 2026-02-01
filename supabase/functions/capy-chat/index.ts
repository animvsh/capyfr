/**
 * CAPY CHAT - Intelligent Prospecting Agent
 * 
 * An AI agent that investigates like a human researcher on Adderall.
 * ReAct-style reasoning: Think → Act → Observe → Reflect → Repeat
 * 
 * Endpoints:
 * - POST / - Chat with optional streaming
 * - GET /health - Health check
 */

import type { ChatRequest, StreamEvent } from './types.ts';
import { routeRequest, routeRequestStreaming } from './router.ts';

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, accept',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

// Error codes
const ErrorCodes = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  BAD_REQUEST: 'BAD_REQUEST',
} as const;

/**
 * Create error response
 */
function errorResponse(message: string, status: number, code?: string): Response {
  return new Response(
    JSON.stringify({
      success: false,
      error: message,
      code,
    }),
    {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    }
  );
}

/**
 * Create streaming response
 */
function createStreamingResponse(
  generator: AsyncGenerator<StreamEvent>
): Response {
  const encoder = new TextEncoder();
  
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of generator) {
          const data = JSON.stringify(event);
          controller.enqueue(encoder.encode(`data: ${data}\n\n`));
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      } catch (error) {
        const errorEvent: StreamEvent = {
          type: 'error',
          data: { message: error instanceof Error ? error.message : 'Stream error' },
          timestamp: Date.now(),
        };
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(errorEvent)}\n\n`));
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
 * Health check response
 */
function healthCheck(): Response {
  return new Response(
    JSON.stringify({
      success: true,
      status: 'healthy',
      version: '1.0.0',
      capabilities: [
        'discover_businesses',
        'discover_people',
        'find_owners',
        'find_by_role',
        'streaming',
      ],
      sources: [
        'yelp',
        'google_maps',
        'yellow_pages',
        'linkedin',
        'apollo',
        'crunchbase',
        'business_registry',
        'website',
        'conference',
        'web_search',
      ],
    }),
    {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    }
  );
}

/**
 * Main handler
 */
Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const url = new URL(req.url);
  
  // Health check endpoint
  if (req.method === 'GET' && (url.pathname === '/health' || url.pathname.endsWith('/health'))) {
    return healthCheck();
  }

  // Main chat endpoint
  if (req.method === 'POST') {
    try {
      const body = await req.json() as Partial<ChatRequest>;
      
      // Validate request
      if (!body.message) {
        return errorResponse('Missing message field', 400, ErrorCodes.VALIDATION_ERROR);
      }
      
      // Build request object
      const request: ChatRequest = {
        sessionId: body.sessionId || crypto.randomUUID(),
        userId: body.userId || 'anonymous',
        message: body.message,
        conversationHistory: body.conversationHistory || [],
        stream: body.stream ?? false,
      };
      
      // Check for streaming request
      const acceptHeader = req.headers.get('accept') || '';
      const wantsStream = request.stream || acceptHeader.includes('text/event-stream');
      
      if (wantsStream) {
        // Return streaming response
        return createStreamingResponse(routeRequestStreaming(request));
      }
      
      // Return JSON response
      const response = await routeRequest(request);
      
      return new Response(
        JSON.stringify(response),
        {
          status: response.success ? 200 : 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
      
    } catch (error) {
      console.error('Handler error:', error);
      return errorResponse(
        error instanceof Error ? error.message : 'Internal server error',
        500,
        ErrorCodes.INTERNAL_ERROR
      );
    }
  }

  // Method not allowed
  return errorResponse('Method not allowed', 405, ErrorCodes.BAD_REQUEST);
});

// Export for testing
export { routeRequest, routeRequestStreaming };
