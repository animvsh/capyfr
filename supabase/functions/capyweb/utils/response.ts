/**
 * Standardized API Response Utilities
 * 
 * All edge functions should use these helpers for consistent responses.
 */

// CORS headers shared across all functions
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

// ============= Response Types =============

export interface SuccessResponse<T> {
  success: true;
  data: T;
  message?: string;
}

export interface ErrorResponse {
  success: false;
  error: string;
  code?: string;
}

export interface PaginatedData<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface PaginationParams {
  limit?: number;
  offset?: number;
}

// ============= Response Builders =============

/**
 * Create a success response
 */
export function successResponse<T>(
  data: T, 
  message?: string,
  status = 200
): Response {
  const body: SuccessResponse<T> = {
    success: true,
    data,
    ...(message && { message }),
  };

  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * Create an error response
 */
export function errorResponse(
  error: string | Error,
  status = 500,
  code?: string
): Response {
  const body: ErrorResponse = {
    success: false,
    error: error instanceof Error ? error.message : error,
    ...(code && { code }),
  };

  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * Create a paginated success response
 */
export function paginatedResponse<T>(
  items: T[],
  total: number,
  limit: number,
  offset: number,
  message?: string
): Response {
  const data: PaginatedData<T> = {
    items,
    total,
    limit,
    offset,
    hasMore: offset + items.length < total,
  };

  return successResponse(data, message);
}

// ============= Pagination Helpers =============

/**
 * Parse pagination parameters with defaults
 */
export function parsePagination(
  params: PaginationParams,
  defaults = { limit: 20, maxLimit: 100 }
): { limit: number; offset: number } {
  let limit = params.limit ?? defaults.limit;
  const offset = params.offset ?? 0;

  // Enforce max limit
  if (limit > defaults.maxLimit) {
    limit = defaults.maxLimit;
  }
  if (limit < 1) {
    limit = 1;
  }

  return { limit, offset: Math.max(0, offset) };
}

/**
 * Apply pagination to an array
 */
export function paginate<T>(
  items: T[],
  limit: number,
  offset: number
): { items: T[]; total: number } {
  return {
    items: items.slice(offset, offset + limit),
    total: items.length,
  };
}

// ============= Error Codes =============

export const ErrorCodes = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  UNAUTHORIZED: 'UNAUTHORIZED',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  TIMEOUT: 'TIMEOUT',
  BAD_REQUEST: 'BAD_REQUEST',
} as const;

// ============= CORS Handler =============

/**
 * Handle CORS preflight request
 */
export function handleCors(req: Request): Response | null {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  return null;
}

/**
 * Validate HTTP method
 */
export function validateMethod(
  req: Request, 
  allowedMethods: string[]
): Response | null {
  if (!allowedMethods.includes(req.method)) {
    return errorResponse(
      `Method ${req.method} not allowed`,
      405,
      ErrorCodes.BAD_REQUEST
    );
  }
  return null;
}
