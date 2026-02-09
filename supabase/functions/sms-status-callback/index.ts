/**
 * SMS Status Callback Handler
 * Receives delivery status updates from Twilio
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
    // Parse form data from Twilio
    const formData = await req.formData();
    const messageSid = formData.get('MessageSid') as string;
    const messageStatus = formData.get('MessageStatus') as string;
    const errorCode = formData.get('ErrorCode') as string | null;

    if (!messageSid || !messageStatus) {
      return new Response('Missing required parameters', { status: 400 });
    }

    // Initialize Supabase
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Map Twilio status to our status
    const statusMap: Record<string, 'sent' | 'delivered' | 'failed' | 'undelivered'> = {
      queued: 'sent',
      sent: 'sent',
      delivered: 'delivered',
      undelivered: 'undelivered',
      failed: 'failed',
      read: 'delivered', // Treat read as delivered
    };

    const newStatus = statusMap[messageStatus] || 'sent';

    // Update message status
    const { data: message } = await supabase
      .from('sms_messages')
      .select('id, conversation_id, created_at')
      .eq('twilio_message_id', messageSid)
      .single();

    if (message) {
      const updateData: any = {
        status: newStatus,
        twilio_status: messageStatus,
      };

      if (newStatus === 'delivered') {
        updateData.delivered_at = new Date().toISOString();
      }

      if (errorCode && newStatus === 'failed') {
        updateData.error_message = `Twilio error: ${errorCode}`;
      }

      await supabase
        .from('sms_messages')
        .update(updateData)
        .eq('id', message.id);

      // Update analytics (async)
      const today = new Date().toISOString().split('T')[0];

      // Get twilio_number from conversation
      const { data: conversation } = await supabase
        .from('sms_conversations')
        .select('twilio_number')
        .eq('id', message.conversation_id)
        .single();

      if (conversation) {
        // Get or create analytics record
        await supabase
          .from('sms_analytics')
          .upsert({
            date: today,
            twilio_number_id: conversation.twilio_number,
          }, {
            onConflict: 'date,twilio_number_id',
          });
      }
    }

    return new Response('OK', { status: 200, headers: corsHeaders });

  } catch (error) {
    console.error('Status callback error:', error);
    return new Response('Error processing status', { status: 500 });
  }
});
