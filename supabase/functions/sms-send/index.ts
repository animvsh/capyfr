/**
 * SMS Send Handler
 * Sends outbound SMS via Twilio API
 *
 * Environment Variables:
 * - TWILIO_ACCOUNT_SID: Twilio account SID
 * - TWILIO_AUTH_TOKEN: Twilio auth token
 * - TWILIO_MESSAGING_SERVICE_ID: Optional messaging service ID
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MAX_CHARS = 280;

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { action } = body;

    // Support two modes:
    // 1. Direct send with phone/lead_id (for chat-based messaging)
    // 2. Existing conversation_id mode (for UI)

    if (action === 'send') {
      const { phone, lead_id, message: userMessage } = body;

      if (!phone) {
        return new Response('Missing phone number', {
          status: 400,
          headers: corsHeaders,
        });
      }

      // Get user from auth header
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) {
        return new Response('Missing authorization', { status: 401, headers: corsHeaders });
      }

      // Initialize Supabase
      const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
      const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY')!;
      const supabase = createClient(supabaseUrl, supabaseKey);

      // Get user from auth
      const { data: { user }, error: authError } = await supabase.auth.getUser(authHeader.replace('Bearer ', ''));
      if (authError || !user) {
        return new Response('Invalid authorization', { status: 401, headers: corsHeaders });
      }

      // Get or find/create Twilio number
      const { data: twilioNumbers } = await supabase
        .from('twilio_numbers')
        .select('phone_number')
        .eq('status', 'active')
        .limit(1);

      const twilioNumber = twilioNumbers && twilioNumbers.length > 0
        ? twilioNumbers[0].phone_number
        : Deno.env.get('TWILIO_PHONE_NUMBER') || '+16505188736';

      // Generate AI message if not provided
      let message = userMessage;
      if (!message && lead_id) {
        // Get lead info for personalization
        const { data: lead } = await supabase
          .from('leads')
          .select('name, company, title')
          .eq('id', lead_id)
          .single();

        const firstName = lead?.name?.split(' ')[0] || 'there';
        message = `Hey ${firstName}, this is from Capy. Quick question about ${lead?.company || 'your company'}...`;
      }

      if (!message) {
        return new Response('Missing message content', { status: 400, headers: corsHeaders });
      }

      // Validate message length
      if (message.length > MAX_CHARS) {
        return new Response(`Message exceeds ${MAX_CHARS} character limit`, {
          status: 400,
          headers: corsHeaders,
        });
      }

      // Find or create conversation
      let conversationId: string;

      const { data: existingConv } = await supabase
        .from('sms_conversations')
        .select('id')
        .eq('user_id', user.id)
        .eq('phone_number', phone)
        .maybeSingle();

      if (existingConv) {
        conversationId = existingConv.id;
      } else {
        // Get lead info for new conversation
        const { data: lead } = await supabase
          .from('leads')
          .select('name, company')
          .eq('id', lead_id)
          .maybeSingle();

        const { data: newConv } = await supabase
          .from('sms_conversations')
          .insert({
            user_id: user.id,
            lead_id: lead_id,
            phone_number: phone,
            lead_name: lead?.name || null,
            lead_company: lead?.company || null,
            twilio_number: twilioNumber,
            capy_enabled: true,
          })
          .select('id')
          .single();

        conversationId = newConv!.id;
      }

      // Send via Twilio
      const twilioAccountSid = Deno.env.get('TWILIO_ACCOUNT_SID');
      const twilioAuthToken = Deno.env.get('TWILIO_AUTH_TOKEN');

      if (!twilioAccountSid || !twilioAuthToken) {
        // Return mock response for testing if Twilio not configured
        console.log('Twilio not configured, returning mock response');

        await supabase
          .from('sms_messages')
          .insert({
            conversation_id: conversationId,
            direction: 'outbound',
            status: 'sent',
            body: message,
            sent_at: new Date().toISOString(),
          });

        await supabase
          .from('sms_conversations')
          .update({ last_message_at: new Date().toISOString() })
          .eq('id', conversationId);

        return new Response(
          JSON.stringify({
            message_id: `mock_${Date.now()}`,
            status: 'sent',
            message: 'SMS queued (Twilio not configured)',
          }),
          {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        );
      }

      const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${twilioAccountSid}/Messages.json`;

      const twilioFormData = new URLSearchParams({
        From: twilioNumber,
        To: phone,
        Body: message,
      });

      const twilioResponse = await fetch(twilioUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Basic ${btoa(`${twilioAccountSid}:${twilioAuthToken}`)}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: twilioFormData.toString(),
      });

      if (!twilioResponse.ok) {
        const errorText = await twilioResponse.text();
        console.error('Twilio error:', errorText);
        throw new Error(`Twilio API error: ${twilioResponse.status} - ${errorText}`);
      }

      const twilioData = await twilioResponse.json();

      // Store outbound message
      const { data: msgData } = await supabase
        .from('sms_messages')
        .insert({
          conversation_id: conversationId,
          direction: 'outbound',
          status: 'sent',
          twilio_message_id: twilioData.sid,
          body: message,
          sent_at: new Date().toISOString(),
        })
        .select('id')
        .single();

      // Update conversation timestamp
      await supabase
        .from('sms_conversations')
        .update({ last_message_at: new Date().toISOString() })
        .eq('id', conversationId);

      return new Response(
        JSON.stringify({
          message_id: msgData?.id,
          twilio_sid: twilioData.sid,
          status: 'sent',
          phone: phone,
        }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    // Original mode - send to existing conversation
    const { conversation_id, message, scheduled_for } = body;

    if (!conversation_id || !message) {
      return new Response('Missing required parameters', {
        status: 400,
        headers: corsHeaders,
      });
    }

    // Validate message length
    if (message.length > MAX_CHARS) {
      return new Response(`Message exceeds ${MAX_CHARS} character limit`, {
        status: 400,
        headers: corsHeaders,
      });
    }

    // Initialize Supabase
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get conversation details
    const { data: conversation, error: convError } = await supabase
      .from('sms_conversations')
      .select('*, user_id')
      .eq('id', conversation_id)
      .single();

    if (convError || !conversation) {
      return new Response('Conversation not found', {
        status: 404,
        headers: corsHeaders,
      });
    }

    // Check if phone is opted out
    const { data: optOut } = await supabase
      .from('sms_opt_outs')
      .select('phone_number')
      .eq('phone_number', conversation.phone_number)
      .maybeSingle();

    if (optOut) {
      return new Response('Phone number has opted out', {
        status: 400,
        headers: corsHeaders,
      });
    }

    // Check rate limits
    const now = new Date();
    const today = now.toISOString().split('T')[0];

    // Check per-lead daily limit
    const { data: leadCount } = await supabase
      .from('sms_rate_limits')
      .select('count')
      .eq('scope', 'lead')
      .eq('scope_id', conversation.lead_id)
      .gte('window_start', today)
      .single();

    if (leadCount && leadCount.count >= 3) {
      return new Response('Daily limit exceeded for this lead', {
        status: 429,
        headers: corsHeaders,
      });
    }

    // Send via Twilio
    const twilioAccountSid = Deno.env.get('TWILIO_ACCOUNT_SID')!;
    const twilioAuthToken = Deno.env.get('TWILIO_AUTH_TOKEN')!;
    const twilioNumber = conversation.twilio_number;

    const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${twilioAccountSid}/Messages.json`;

    const twilioFormData = new URLSearchParams({
      From: twilioNumber,
      To: conversation.phone_number,
      Body: message,
    });

    if (Deno.env.get('TWILIO_MESSAGING_SERVICE_ID')) {
      twilioFormData.append('MessagingServiceSid', Deno.env.get('TWILIO_MESSAGING_SERVICE_ID')!);
    }

    const twilioResponse = await fetch(twilioUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${btoa(`${twilioAccountSid}:${twilioAuthToken}`)}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: twilioFormData.toString(),
    });

    if (!twilioResponse.ok) {
      const errorText = await twilioResponse.text();
      console.error('Twilio error:', errorText);
      throw new Error(`Twilio API error: ${twilioResponse.status}`);
    }

    const twilioData = await twilioResponse.json();

    // Store outbound message
    const { data: msgData, error: msgError } = await supabase
      .from('sms_messages')
      .insert({
        conversation_id: conversation_id,
        direction: 'outbound',
        status: 'sent',
        twilio_message_id: twilioData.sid,
        body: message,
        sent_at: new Date().toISOString(),
      })
      .select('id')
      .single();

    if (msgError) throw msgError;

    // Update conversation timestamp
    await supabase
      .from('sms_conversations')
      .update({ last_message_at: new Date().toISOString() })
      .eq('id', conversation_id);

    // Update rate limit counter
    await supabase.rpc('increment_rate_limit', {
      p_scope: 'lead',
      p_scope_id: conversation.lead_id,
    });

    return new Response(
      JSON.stringify({
        message_id: msgData.id,
        twilio_sid: twilioData.sid,
        status: 'sent',
      }),
      {
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
        },
      }
    );

  } catch (error) {
    console.error('SMS send error:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
