/**
 * Unified Lead Discovery - Simple wrapper around CapyWeb
 * 
 * Provides a streamlined interface for common lead discovery use cases.
 * 
 * Response format follows the standard API format:
 * - Success: { success: true, data: { ... } }
 * - Error: { success: false, error: string, code?: string }
 */

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

// Error codes for consistent error responses
const ErrorCodes = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  BAD_REQUEST: 'BAD_REQUEST',
  UPSTREAM_ERROR: 'UPSTREAM_ERROR',
} as const;

interface LeadRequest {
  query: string;
  location?: string;
  industry?: string;
  maxResults?: number;
  limit?: number;
  offset?: number;
  requireEmail?: boolean;
  requirePhone?: boolean;
  minRating?: number;
}

interface SimpleLead {
  name: string;
  phone?: string;
  email?: string;
  website?: string;
  address?: string;
  city?: string;
  state?: string;
  rating?: number;
  source: string;
}

interface PaginationInfo {
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

interface LeadResponseData {
  query: string;
  leads: SimpleLead[];
  pagination: PaginationInfo;
  processingTimeMs: number;
}

interface SuccessResponse {
  success: true;
  data: LeadResponseData;
  message?: string;
}

interface ErrorResponse {
  success: false;
  error: string;
  code?: string;
}

type LeadResponse = SuccessResponse | ErrorResponse;

/**
 * Parse pagination params with defaults
 */
function parsePagination(
  limit?: number, 
  offset?: number,
  maxResults?: number
): { limit: number; offset: number } {
  let finalLimit = limit ?? maxResults ?? 20;
  const finalOffset = offset ?? 0;
  
  // Enforce max limit
  if (finalLimit > 100) finalLimit = 100;
  if (finalLimit < 1) finalLimit = 1;
  
  return { 
    limit: finalLimit, 
    offset: Math.max(0, finalOffset) 
  };
}

/**
 * Create standardized error response
 */
function createErrorResponse(error: string, code?: string): ErrorResponse {
  return {
    success: false,
    error,
    ...(code && { code }),
  };
}

/**
 * Call the main CapyWeb function
 */
async function callCapyWeb(request: LeadRequest): Promise<LeadResponse> {
  const startTime = performance.now();
  
  // Parse pagination params
  const { limit, offset } = parsePagination(
    request.limit,
    request.offset,
    request.maxResults
  );
  
  // Build the query string
  let query = request.query;
  if (request.location && !query.toLowerCase().includes(' in ')) {
    query = `${query} in ${request.location}`;
  }
  if (request.industry && !query.toLowerCase().includes(request.industry.toLowerCase())) {
    query = `${request.industry} ${query}`;
  }

  // Get the CapyWeb URL
  const capywebUrl = Deno.env.get('CAPYWEB_URL') || 
    'http://localhost:54321/functions/v1/capyweb';

  try {
    const response = await fetch(capywebUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${Deno.env.get('SUPABASE_ANON_KEY') || ''}`,
      },
      body: JSON.stringify({
        query,
        limit,
        offset,
        filters: {
          hasEmail: request.requireEmail,
          hasPhone: request.requirePhone,
          minRating: request.minRating,
        },
      }),
    });

    if (!response.ok) {
      throw new Error(`CapyWeb returned ${response.status}`);
    }

    const data = await response.json();
    const processingTimeMs = Math.round(performance.now() - startTime);

    // Handle new response format from capyweb (with data wrapper)
    const leadsData = data.data?.leads || data.leads || [];
    const paginationData = data.data?.pagination;
    
    // Transform to simplified lead format
    const leads: SimpleLead[] = leadsData.map((lead: Record<string, unknown>) => ({
      name: lead.name,
      phone: lead.phone,
      email: lead.email,
      website: lead.website,
      address: lead.address,
      city: lead.city,
      state: lead.state,
      rating: lead.rating,
      source: Array.isArray(lead.sources) ? lead.sources.join(', ') : lead.source,
    }));

    // Build pagination info
    const pagination: PaginationInfo = paginationData ? {
      total: paginationData.total,
      limit: paginationData.limit,
      offset: paginationData.offset,
      hasMore: paginationData.hasMore,
    } : {
      total: leads.length,
      limit,
      offset,
      hasMore: false,
    };

    return {
      success: true,
      data: {
        query,
        leads,
        pagination,
        processingTimeMs,
      },
    };

  } catch (error) {
    return createErrorResponse(
      error instanceof Error ? error.message : 'Unknown error',
      ErrorCodes.UPSTREAM_ERROR
    );
  }
}

/**
 * Handle GET request (simple query param interface)
 */
function handleGet(url: URL): LeadRequest {
  const limitStr = url.searchParams.get('limit');
  const offsetStr = url.searchParams.get('offset');
  
  return {
    query: url.searchParams.get('q') || url.searchParams.get('query') || '',
    location: url.searchParams.get('location') || url.searchParams.get('loc') || undefined,
    industry: url.searchParams.get('industry') || url.searchParams.get('type') || undefined,
    limit: limitStr ? parseInt(limitStr, 10) : undefined,
    offset: offsetStr ? parseInt(offsetStr, 10) : undefined,
    requireEmail: url.searchParams.get('email') === 'true',
    requirePhone: url.searchParams.get('phone') === 'true',
    minRating: parseFloat(url.searchParams.get('rating') || '0') || undefined,
  };
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    let request: LeadRequest;

    if (req.method === 'GET') {
      const url = new URL(req.url);
      request = handleGet(url);
    } else if (req.method === 'POST') {
      request = await req.json();
    } else {
      const errorResp = createErrorResponse('Method not allowed', ErrorCodes.BAD_REQUEST);
      return new Response(
        JSON.stringify(errorResp),
        { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!request.query) {
      const errorResp = createErrorResponse('Missing query parameter', ErrorCodes.VALIDATION_ERROR);
      return new Response(
        JSON.stringify(errorResp),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const response = await callCapyWeb(request);

    return new Response(
      JSON.stringify(response),
      { 
        status: response.success ? 200 : 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );

  } catch (error) {
    const errorResp = createErrorResponse(
      error instanceof Error ? error.message : 'Internal server error',
      ErrorCodes.INTERNAL_ERROR
    );
    return new Response(
      JSON.stringify(errorResp),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
