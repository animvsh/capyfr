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
 * Health check response with source availability
 */
function healthCheck(): Response {
  // Check which API keys are available
  const apiKeys: Record<string, boolean> = {
    GEMINI_API_KEY: !!Deno.env.get('GEMINI_API_KEY'),
    BRAVE_API_KEY: !!Deno.env.get('BRAVE_API_KEY'),
    SERPER_API_KEY: !!Deno.env.get('SERPER_API_KEY'),
    PERPLEXITY_API_KEY: !!Deno.env.get('PERPLEXITY_API_KEY'),
    GOOGLE_PLACES_API_KEY: !!Deno.env.get('GOOGLE_PLACES_API_KEY'),
    YELP_API_KEY: !!Deno.env.get('YELP_API_KEY'),
    APOLLO_API_KEY: !!Deno.env.get('APOLLO_API_KEY'),
    CRUNCHBASE_API_KEY: !!Deno.env.get('CRUNCHBASE_API_KEY'),
    HUNTER_API_KEY: !!Deno.env.get('HUNTER_API_KEY'),
    // Email providers
    RESEND_API_KEY: !!Deno.env.get('RESEND_API_KEY'),
    SENDGRID_API_KEY: !!Deno.env.get('SENDGRID_API_KEY'),
    NYLAS_API_KEY: !!Deno.env.get('NYLAS_API_KEY'),
    GMAIL_REFRESH_TOKEN: !!Deno.env.get('GMAIL_REFRESH_TOKEN'),
  };
  
  const hasWebSearch = apiKeys.BRAVE_API_KEY || apiKeys.SERPER_API_KEY || 
                       apiKeys.PERPLEXITY_API_KEY || apiKeys.GEMINI_API_KEY;
  
  // Determine available sources
  const sources: Record<string, { available: boolean; mode: string }> = {
    yelp: { available: true, mode: apiKeys.YELP_API_KEY ? 'api' : 'scraping' },
    google_maps: { available: apiKeys.GOOGLE_PLACES_API_KEY || apiKeys.SERPER_API_KEY, mode: apiKeys.GOOGLE_PLACES_API_KEY ? 'api' : 'serper' },
    yellow_pages: { available: true, mode: 'scraping' },
    linkedin: { available: apiKeys.SERPER_API_KEY || apiKeys.GEMINI_API_KEY, mode: apiKeys.SERPER_API_KEY ? 'serper' : 'gemini' },
    apollo: { available: apiKeys.APOLLO_API_KEY, mode: 'api' },
    crunchbase: { available: apiKeys.CRUNCHBASE_API_KEY || apiKeys.SERPER_API_KEY, mode: apiKeys.CRUNCHBASE_API_KEY ? 'api' : 'serper' },
    business_registry: { available: true, mode: 'scraping' },
    website: { available: true, mode: 'scraping' },
    conference: { available: apiKeys.SERPER_API_KEY, mode: 'serper' },
    web_search: { available: hasWebSearch, mode: apiKeys.BRAVE_API_KEY ? 'brave' : apiKeys.SERPER_API_KEY ? 'serper' : apiKeys.GEMINI_API_KEY ? 'gemini' : 'none' },
    hunter: { available: apiKeys.HUNTER_API_KEY, mode: 'api' },
  };
  
  const availableSources = Object.entries(sources)
    .filter(([_, v]) => v.available)
    .map(([k, _]) => k);
  
  // Determine capabilities based on available sources
  const capabilities = ['streaming'];
  if (sources.yelp.available || sources.yellow_pages.available) {
    capabilities.push('discover_businesses');
  }
  if (sources.linkedin.available || sources.apollo.available) {
    capabilities.push('discover_people', 'find_by_role');
  }
  if (sources.business_registry.available) {
    capabilities.push('find_owners');
  }
  
  // Email capabilities
  const canSendEmail = apiKeys.RESEND_API_KEY || apiKeys.SENDGRID_API_KEY || 
                       (apiKeys.NYLAS_API_KEY && !!Deno.env.get('NYLAS_GRANT_ID'));
  const canReadEmail = (apiKeys.NYLAS_API_KEY && !!Deno.env.get('NYLAS_GRANT_ID')) ||
                       (apiKeys.GMAIL_REFRESH_TOKEN && !!Deno.env.get('GMAIL_CLIENT_ID'));
  
  if (canSendEmail) {
    capabilities.push('send_email');
  }
  if (canReadEmail) {
    capabilities.push('read_emails', 'search_emails');
  }
  
  // Email outreach capability (requires Hunter.io + email sending)
  const canEmailOutreach = apiKeys.HUNTER_API_KEY && canSendEmail;
  if (canEmailOutreach) {
    capabilities.push('email_outreach');
  } else if (apiKeys.HUNTER_API_KEY) {
    capabilities.push('email_outreach_draft'); // Can draft but not send
  }
  
  // Email provider details
  const emailProviders = {
    send: canSendEmail ? (apiKeys.RESEND_API_KEY ? 'resend' : apiKeys.SENDGRID_API_KEY ? 'sendgrid' : 'nylas') : 'none',
    read: canReadEmail ? (apiKeys.NYLAS_API_KEY ? 'nylas' : 'gmail') : 'none',
    fromEmail: Deno.env.get('EMAIL_FROM'),
  };
  
  // Build warnings
  const warnings: string[] = [];
  if (!hasWebSearch) {
    warnings.push('No web search API configured. People search and general queries will be limited.');
  }
  if (!canSendEmail) {
    warnings.push('Email sending not configured. Set RESEND_API_KEY, SENDGRID_API_KEY, or NYLAS_API_KEY + NYLAS_GRANT_ID.');
  }
  if (!canReadEmail) {
    warnings.push('Email reading not configured. Set NYLAS_API_KEY + NYLAS_GRANT_ID, or Gmail OAuth credentials.');
  }
  if (!apiKeys.HUNTER_API_KEY) {
    warnings.push('Hunter.io not configured. Set HUNTER_API_KEY for bulk email outreach to companies.');
  }
  
  return new Response(
    JSON.stringify({
      success: true,
      status: 'healthy',
      version: '1.0.0',
      capabilities,
      sources: availableSources,
      sourceDetails: sources,
      email: emailProviders,
      apiKeysConfigured: Object.entries(apiKeys)
        .filter(([_, v]) => v)
        .map(([k, _]) => k),
      warnings,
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
const port = parseInt(Deno.env.get('PORT') || '8000');
Deno.serve({ port }, async (req) => {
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
      const body = await req.json() as Partial<ChatRequest> & { query?: string };
      
      // Accept either 'message' or 'query' field (for compatibility with capyweb frontend)
      const messageText = body.message || body.query;
      
      // Validate request
      if (!messageText) {
        return errorResponse('Missing message or query field', 400, ErrorCodes.VALIDATION_ERROR);
      }
      
      // Build request object
      const request: ChatRequest = {
        sessionId: body.sessionId || crypto.randomUUID(),
        userId: body.userId || 'anonymous',
        message: messageText,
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
