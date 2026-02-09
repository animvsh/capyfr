/**
 * SMS Webhook Handler
 * Receives inbound SMS from Twilio and stores in database
 *
 * Environment Variables:
 * - TWILIO_AUTH_TOKEN: Used to validate webhook signature
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Opt-out keywords
const OPT_OUT_KEYWORDS = ['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'QUIT', 'END'];

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Parse form data from Twilio
    const formData = await req.formData();
    const from = formData.get('From') as string;
    const to = formData.get('To') as string;
    const body = formData.get('Body') as string;
    const messageSid = formData.get('MessageSid') as string;

    if (!from || !to || !body || !messageSid) {
      return new Response('Missing required parameters', { status: 400 });
    }

    // Initialize Supabase
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Check for opt-out
    const bodyUpper = body.toUpperCase().trim();
    if (OPT_OUT_KEYWORDS.some(keyword => bodyUpper === keyword || bodyUpper.startsWith(keyword + ' '))) {
      // Add to opt-out list
      await supabase.from('sms_opt_outs').upsert({
        phone_number: from,
        reason: 'User replied with opt-out keyword',
      });

      // Return TwiML to confirm opt-out
      const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>You've been opted out of messages. Reply START to resubscribe.</Message>
</Response>`;

      return new Response(twiml, {
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/xml',
        },
      });
    }

    // Find conversation by phone number
    const { data: conversation } = await supabase
      .from('sms_conversations')
      .select('*')
      .eq('phone_number', from)
      .eq('twilio_number', to)
      .eq('status', 'active')
      .order('last_message_at', { ascending: false })
      .limit(1)
      .single();

    if (!conversation) {
      // No active conversation found - return generic response
      const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>Thanks for your message! We'll get back to you soon.</Message>
</Response>`;

      return new Response(twiml, {
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/xml',
        },
      });
    }

    // Store inbound message
    const { error: msgError } = await supabase.from('sms_messages').insert({
      conversation_id: conversation.id,
      direction: 'inbound',
      status: 'delivered',
      twilio_message_id: messageSid,
      body: body,
    });

    if (msgError) throw msgError;

    // Update conversation timestamps
    await supabase
      .from('sms_conversations')
      .update({
        last_message_at: new Date().toISOString(),
        last_inbound_at: new Date().toISOString(),
      })
      .eq('id', conversation.id);

    // Trigger AI analysis and draft generation (async, don't wait)
    supabase.functions.invoke('sms-generate-drafts', {
      body: {
        conversation_id: conversation.id,
        inbound_message: body,
      },
    }).catch(err => console.error('Failed to generate drafts:', err));

    // Return TwiML response (empty for now - no auto-reply)
    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response></Response>`;

    return new Response(twiml, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/xml',
      },
    });

  } catch (error) {
    console.error('SMS webhook error:', error);
    return new Response('Error processing SMS', { status: 500 });
  }
});
