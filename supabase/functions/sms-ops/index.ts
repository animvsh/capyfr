/**
 * SMS Ops Dashboard Handler
 * Provides data and controls for SMS operations
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    const path = url.pathname.replace('/functions/v1/sms-ops', '').replace('/sms-ops', '') || '/';

    // Initialize Supabase
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // GET /health - Overall system health
    if (req.method === 'GET' && path === '/health') {
      const today = new Date().toISOString().split('T')[0];

      const { data: stats } = await supabase
        .from('sms_analytics')
        .select('total_sent, total_delivered, total_failed, delivery_rate')
        .eq('date', today);

      const totalSent = stats?.reduce((sum, s) => sum + (s.total_sent || 0), 0) || 0;
      const totalDelivered = stats?.reduce((sum, s) => sum + (s.total_delivered || 0), 0) || 0;
      const totalFailed = stats?.reduce((sum, s) => sum + (s.total_failed || 0), 0) || 0;

      const health = {
        status: totalSent > 0 ? (totalFailed / totalSent < 0.1 ? 'healthy' : 'degraded') : 'healthy',
        today: {
          sent: totalSent,
          delivered: totalDelivered,
          failed: totalFailed,
          delivery_rate: totalSent > 0 ? totalDelivered / totalSent : 1,
        },
      };

      return new Response(JSON.stringify(health), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // GET /numbers - Twilio number pool status
    if (req.method === 'GET' && path === '/numbers') {
      const { data: numbers } = await supabase
        .from('twilio_numbers')
        .select('*')
        .order('health_score', { ascending: false });

      return new Response(JSON.stringify({ numbers }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // GET /conversations - Active conversation stats
    if (req.method === 'GET' && path === '/conversations') {
      const { data: stats } = await supabase
        .from('sms_conversations')
        .select('status, trust_level, autonomy_mode');

      const byStatus = (stats || []).reduce((acc: any, c: any) => {
        acc[c.status] = (acc[c.status] || 0) + 1;
        return acc;
      }, {});

      const byTrustLevel = (stats || []).reduce((acc: any, c: any) => {
        acc[c.trust_level] = (acc[c.trust_level] || 0) + 1;
        return acc;
      }, {});

      return new Response(JSON.stringify({
        total: stats?.length || 0,
        by_status: byStatus,
        by_trust_level: byTrustLevel,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // POST /number/add - Add new Twilio number
    if (req.method === 'POST' && path === '/number/add') {
      const { phone_number, friendly_name } = await req.json();

      if (!phone_number) {
        return new Response('Missing phone_number', { status: 400 });
      }

      const { data, error } = await supabase
        .from('twilio_numbers')
        .insert({
          phone_number,
          friendly_name,
          status: 'active',
        })
        .select()
        .single();

      if (error) throw error;

      return new Response(JSON.stringify(data), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // POST /number/disable - Disable a number
    if (req.method === 'POST' && path === '/number/disable') {
      const { phone_number } = await req.json();

      if (!phone_number) {
        return new Response('Missing phone_number', { status: 400 });
      }

      const { error } = await supabase
        .from('twilio_numbers')
        .update({ status: 'disabled' })
        .eq('phone_number', phone_number);

      if (error) throw error;

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response('Not found', { status: 404, headers: corsHeaders });

  } catch (error) {
    console.error('SMS ops error:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
