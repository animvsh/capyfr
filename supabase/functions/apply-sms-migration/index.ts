/**
 * One-time migration function to create SMS tables
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  // Return SQL for manual execution
  const migrationInfo = {
    action: 'Please execute the migration SQL manually in Supabase SQL Editor',
    file: 'supabase/migrations/20260207000006_sms_messaging.sql',
    tables: [
      'sms_conversations',
      'sms_messages',
      'sms_drafts',
      'twilio_numbers',
      'sms_analytics',
      'sms_rate_limits',
      'sms_opt_outs',
    ],
    functions: [
      'get_or_create_sms_conversation',
      'is_sms_opted_out',
      'add_sms_opt_out',
      'increment_rate_limit',
    ],
    dashboardUrl: 'https://supabase.com/dashboard/project/lnfkmfjlbisdikwmjxdy/sql/new',
  };

  return new Response(JSON.stringify(migrationInfo, null, 2), {
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
});
