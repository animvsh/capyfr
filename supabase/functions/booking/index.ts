/**
 * BOOKING EDGE FUNCTION
 * 
 * Creates real Google Calendar events and stores bookings in Supabase.
 * 
 * Endpoints:
 * - POST / - Create a new booking
 * - GET /:id - Get booking details
 * - DELETE /:id - Cancel a booking
 * - GET /health - Health check
 * 
 * Required env vars:
 * - GOOGLE_SERVICE_ACCOUNT_KEY: Base64-encoded service account JSON
 * - GOOGLE_CALENDAR_ID: Calendar to add events to
 * - SUPABASE_URL: Supabase project URL
 * - SUPABASE_SERVICE_ROLE_KEY: Supabase service role key
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Types
interface BookingRequest {
  leadId: string;
  leadName: string;
  leadEmail?: string;
  leadPhone?: string;
  leadWebsite?: string;
  startTime: string; // ISO 8601
  endTime: string;   // ISO 8601
  duration: number;  // minutes
  timezone?: string;
  title?: string;
  description?: string;
  userId?: string;
}

interface BookingRecord {
  id: string;
  lead_id: string;
  lead_name: string;
  lead_email?: string;
  lead_phone?: string;
  lead_website?: string;
  title: string;
  description?: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  timezone: string;
  google_event_id?: string;
  google_calendar_link?: string;
  calendar_synced: boolean;
  status: string;
  created_at: string;
  updated_at: string;
}

interface GoogleCalendarEvent {
  id: string;
  htmlLink: string;
  status: string;
}

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
};

// Initialize Supabase client
function getSupabaseClient() {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Missing Supabase configuration');
  }
  
  return createClient(supabaseUrl, supabaseKey);
}

/**
 * Generate JWT for Google Calendar API using service account
 */
async function getGoogleAccessToken(): Promise<string> {
  const serviceAccountKeyBase64 = Deno.env.get('GOOGLE_SERVICE_ACCOUNT_KEY');
  if (!serviceAccountKeyBase64) {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_KEY not configured');
  }
  
  let serviceAccount: {
    client_email: string;
    private_key: string;
    token_uri: string;
  };
  
  try {
    const decoded = atob(serviceAccountKeyBase64);
    serviceAccount = JSON.parse(decoded);
  } catch {
    throw new Error('Invalid GOOGLE_SERVICE_ACCOUNT_KEY format');
  }
  
  const now = Math.floor(Date.now() / 1000);
  const exp = now + 3600; // 1 hour
  
  // JWT Header
  const header = {
    alg: 'RS256',
    typ: 'JWT',
  };
  
  // JWT Payload
  const payload = {
    iss: serviceAccount.client_email,
    scope: 'https://www.googleapis.com/auth/calendar.events',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: exp,
  };
  
  // Encode header and payload
  const encodedHeader = btoa(JSON.stringify(header)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const encodedPayload = btoa(JSON.stringify(payload)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const unsignedToken = `${encodedHeader}.${encodedPayload}`;
  
  // Sign with private key
  const privateKeyPem = serviceAccount.private_key;
  const pemContents = privateKeyPem
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\n/g, '');
  
  const binaryKey = Uint8Array.from(atob(pemContents), c => c.charCodeAt(0));
  
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    binaryKey,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(unsignedToken)
  );
  
  const encodedSignature = btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  
  const jwt = `${unsignedToken}.${encodedSignature}`;
  
  // Exchange JWT for access token
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`,
  });
  
  if (!tokenResponse.ok) {
    const errorText = await tokenResponse.text();
    console.error('Google auth error:', errorText);
    throw new Error(`Failed to get Google access token: ${tokenResponse.status}`);
  }
  
  const tokenData = await tokenResponse.json();
  return tokenData.access_token;
}

/**
 * Create Google Calendar event
 */
async function createGoogleCalendarEvent(
  booking: BookingRequest,
  accessToken: string
): Promise<GoogleCalendarEvent> {
  const calendarId = Deno.env.get('GOOGLE_CALENDAR_ID') || 'primary';
  
  // Build event description
  const descriptionParts = [`Meeting with ${booking.leadName}`];
  if (booking.leadPhone) descriptionParts.push(`📞 Phone: ${booking.leadPhone}`);
  if (booking.leadEmail) descriptionParts.push(`✉️ Email: ${booking.leadEmail}`);
  if (booking.leadWebsite) descriptionParts.push(`🌐 Website: ${booking.leadWebsite}`);
  descriptionParts.push('', 'Booked via CapyFR');
  
  const event = {
    summary: booking.title || `Call with ${booking.leadName}`,
    description: booking.description || descriptionParts.join('\n'),
    start: {
      dateTime: booking.startTime,
      timeZone: booking.timezone || 'America/Los_Angeles',
    },
    end: {
      dateTime: booking.endTime,
      timeZone: booking.timezone || 'America/Los_Angeles',
    },
    attendees: booking.leadEmail ? [{ email: booking.leadEmail }] : [],
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'email', minutes: 60 },
        { method: 'popup', minutes: 15 },
      ],
    },
    conferenceData: {
      createRequest: {
        requestId: crypto.randomUUID(),
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    },
  };
  
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?conferenceDataVersion=1&sendUpdates=all`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(event),
    }
  );
  
  if (!response.ok) {
    const errorText = await response.text();
    console.error('Google Calendar API error:', errorText);
    throw new Error(`Failed to create calendar event: ${response.status}`);
  }
  
  return await response.json();
}

/**
 * Delete Google Calendar event
 */
async function deleteGoogleCalendarEvent(
  eventId: string,
  accessToken: string
): Promise<void> {
  const calendarId = Deno.env.get('GOOGLE_CALENDAR_ID') || 'primary';
  
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
    {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
      },
    }
  );
  
  if (!response.ok && response.status !== 404) {
    const errorText = await response.text();
    console.error('Google Calendar delete error:', errorText);
    throw new Error(`Failed to delete calendar event: ${response.status}`);
  }
}

/**
 * Create a new booking
 */
async function createBooking(req: BookingRequest): Promise<BookingRecord> {
  const supabase = getSupabaseClient();
  
  // Validate required fields
  if (!req.leadId || !req.leadName || !req.startTime || !req.endTime) {
    throw new Error('Missing required fields: leadId, leadName, startTime, endTime');
  }
  
  let googleEventId: string | undefined;
  let googleCalendarLink: string | undefined;
  let calendarSynced = false;
  
  // Try to create Google Calendar event
  try {
    const accessToken = await getGoogleAccessToken();
    const calendarEvent = await createGoogleCalendarEvent(req, accessToken);
    
    googleEventId = calendarEvent.id;
    googleCalendarLink = calendarEvent.htmlLink;
    calendarSynced = true;
    
    console.log('Created Google Calendar event:', googleEventId);
  } catch (error) {
    // Log but don't fail - still save to DB
    console.error('Failed to create Google Calendar event:', error);
  }
  
  // Save to Supabase
  const bookingData = {
    lead_id: req.leadId,
    lead_name: req.leadName,
    lead_email: req.leadEmail || null,
    lead_phone: req.leadPhone || null,
    lead_website: req.leadWebsite || null,
    title: req.title || `Call with ${req.leadName}`,
    description: req.description || null,
    start_time: req.startTime,
    end_time: req.endTime,
    duration_minutes: req.duration || 30,
    timezone: req.timezone || 'America/Los_Angeles',
    google_event_id: googleEventId || null,
    google_calendar_link: googleCalendarLink || null,
    calendar_synced: calendarSynced,
    status: 'scheduled',
    created_by: req.userId || null,
  };
  
  const { data, error } = await supabase
    .from('bookings')
    .insert(bookingData)
    .select()
    .single();
  
  if (error) {
    console.error('Supabase insert error:', error);
    throw new Error(`Failed to save booking: ${error.message}`);
  }
  
  return data as BookingRecord;
}

/**
 * Get booking by ID
 */
async function getBooking(id: string): Promise<BookingRecord | null> {
  const supabase = getSupabaseClient();
  
  const { data, error } = await supabase
    .from('bookings')
    .select('*')
    .eq('id', id)
    .single();
  
  if (error) {
    if (error.code === 'PGRST116') return null; // Not found
    throw new Error(`Failed to get booking: ${error.message}`);
  }
  
  return data as BookingRecord;
}

/**
 * Cancel booking
 */
async function cancelBooking(id: string): Promise<BookingRecord> {
  const supabase = getSupabaseClient();
  
  // Get existing booking
  const existing = await getBooking(id);
  if (!existing) {
    throw new Error('Booking not found');
  }
  
  // Try to delete from Google Calendar
  if (existing.google_event_id) {
    try {
      const accessToken = await getGoogleAccessToken();
      await deleteGoogleCalendarEvent(existing.google_event_id, accessToken);
      console.log('Deleted Google Calendar event:', existing.google_event_id);
    } catch (error) {
      console.error('Failed to delete Google Calendar event:', error);
    }
  }
  
  // Update status in Supabase
  const { data, error } = await supabase
    .from('bookings')
    .update({
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select()
    .single();
  
  if (error) {
    throw new Error(`Failed to cancel booking: ${error.message}`);
  }
  
  return data as BookingRecord;
}

/**
 * List bookings (optional filters)
 */
async function listBookings(filters: {
  leadId?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
}): Promise<BookingRecord[]> {
  const supabase = getSupabaseClient();
  
  let query = supabase
    .from('bookings')
    .select('*')
    .order('start_time', { ascending: true });
  
  if (filters.leadId) {
    query = query.eq('lead_id', filters.leadId);
  }
  if (filters.status) {
    query = query.eq('status', filters.status);
  }
  if (filters.startDate) {
    query = query.gte('start_time', filters.startDate);
  }
  if (filters.endDate) {
    query = query.lte('start_time', filters.endDate);
  }
  if (filters.limit) {
    query = query.limit(filters.limit);
  }
  
  const { data, error } = await query;
  
  if (error) {
    throw new Error(`Failed to list bookings: ${error.message}`);
  }
  
  return (data || []) as BookingRecord[];
}

/**
 * Health check
 */
function healthCheck(): Response {
  const hasGoogleConfig = !!Deno.env.get('GOOGLE_SERVICE_ACCOUNT_KEY');
  const hasSupabaseConfig = !!Deno.env.get('SUPABASE_URL') && !!Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const calendarId = Deno.env.get('GOOGLE_CALENDAR_ID') || 'primary';
  
  return new Response(
    JSON.stringify({
      success: true,
      status: 'healthy',
      version: '1.0.0',
      capabilities: [
        'create_booking',
        'cancel_booking',
        'list_bookings',
        hasGoogleConfig ? 'google_calendar_sync' : null,
      ].filter(Boolean),
      config: {
        googleCalendarConfigured: hasGoogleConfig,
        supabaseConfigured: hasSupabaseConfig,
        calendarId: hasGoogleConfig ? calendarId : 'not_configured',
      },
      warnings: [
        !hasGoogleConfig && 'GOOGLE_SERVICE_ACCOUNT_KEY not set - calendar sync disabled',
        !hasSupabaseConfig && 'Supabase not configured - bookings will not persist',
      ].filter(Boolean),
    }),
    {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    }
  );
}

/**
 * Error response helper
 */
function errorResponse(message: string, status: number): Response {
  return new Response(
    JSON.stringify({ success: false, error: message }),
    {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    }
  );
}

/**
 * Success response helper
 */
function successResponse(data: unknown, status = 200): Response {
  return new Response(
    JSON.stringify({ success: true, data }),
    {
      status,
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
  const pathParts = url.pathname.split('/').filter(Boolean);
  
  // Remove 'booking' prefix if present (edge function routing)
  const relevantPath = pathParts[0] === 'booking' ? pathParts.slice(1) : pathParts;
  
  try {
    // GET /health - Health check
    if (req.method === 'GET' && (relevantPath[0] === 'health' || url.pathname.endsWith('/health'))) {
      return healthCheck();
    }
    
    // GET /list - List bookings
    if (req.method === 'GET' && relevantPath[0] === 'list') {
      const leadId = url.searchParams.get('leadId') || undefined;
      const status = url.searchParams.get('status') || undefined;
      const startDate = url.searchParams.get('startDate') || undefined;
      const endDate = url.searchParams.get('endDate') || undefined;
      const limit = url.searchParams.get('limit') ? parseInt(url.searchParams.get('limit')!) : undefined;
      
      const bookings = await listBookings({ leadId, status, startDate, endDate, limit });
      return successResponse(bookings);
    }
    
    // GET /:id - Get booking by ID
    if (req.method === 'GET' && relevantPath[0] && relevantPath[0] !== 'health' && relevantPath[0] !== 'list') {
      const booking = await getBooking(relevantPath[0]);
      if (!booking) {
        return errorResponse('Booking not found', 404);
      }
      return successResponse(booking);
    }
    
    // POST / - Create booking
    if (req.method === 'POST' && relevantPath.length === 0) {
      const body = await req.json() as BookingRequest;
      const booking = await createBooking(body);
      return successResponse(booking, 201);
    }
    
    // DELETE /:id - Cancel booking
    if (req.method === 'DELETE' && relevantPath[0]) {
      const booking = await cancelBooking(relevantPath[0]);
      return successResponse(booking);
    }
    
    return errorResponse('Not found', 404);
    
  } catch (error) {
    console.error('Handler error:', error);
    return errorResponse(
      error instanceof Error ? error.message : 'Internal server error',
      500
    );
  }
});
