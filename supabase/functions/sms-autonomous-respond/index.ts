/**
 * SMS Autonomous Respond Handler
 * Generates and sends autonomous AI responses when Capy is enabled
 *
 * Called by sms-webhook when:
 * - capy_enabled = true
 * - autonomy_mode = 'autonomous' or 'assisted'
 * - trust_level != 'locked'
 *
 * Environment Variables:
 * - GEMINI_API_KEY: For AI response generation
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface AutonomousResponseRequest {
  conversation_id: string;
  inbound_message_id: string;
  inbound_message_body: string;
}

interface GeneratedDraft {
  draft_text: string;
  intent: string;
  score: number;
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: corsHeaders });
  }

  try {
    const { conversation_id, inbound_message_id, inbound_message_body }: AutonomousResponseRequest = await req.json();

    if (!conversation_id || !inbound_message_id) {
      return new Response(
        JSON.stringify({ error: 'Missing required parameters' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Initialize Supabase
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get conversation details
    const { data: conversation, error: convError } = await supabase
      .from('sms_conversations')
      .select('*, lead:leads(id, name, company, title)')
      .eq('id', conversation_id)
      .single();

    if (convError || !conversation) {
      throw new Error('Conversation not found');
    }

    // Check if autonomous response should be sent
    const shouldAutoRespond =
      conversation.capy_enabled &&
      conversation.autonomy_mode === 'autonomous' &&
      conversation.trust_level !== 'locked';

    if (!shouldAutoRespond) {
      return new Response(
        JSON.stringify({
          success: true,
          message: 'Autonomous response not enabled for this conversation',
          sent: false,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get conversation history for context
    const { data: messages } = await supabase
      .from('sms_messages')
      .select('id, direction, body, created_at')
      .eq('conversation_id', conversation_id)
      .order('created_at', { ascending: true })
      .limit(20);

    // Generate AI response
    const response = await generateAutonomousResponse(
      inbound_message_body,
      messages || [],
      conversation.lead
    );

    if (!response) {
      throw new Error('Failed to generate autonomous response');
    }

    // Send the response via sms-send
    const { data: sendData, error: sendError } = await supabase.functions.invoke('sms-send', {
      body: {
        conversation_id,
        message: response.draft_text,
        action: 'send',
      },
    });

    if (sendError) {
      throw sendError;
    }

    // Log autonomous action for visibility
    await supabase.from('sms_autonomous_actions').insert({
      conversation_id,
      inbound_message_id,
      outbound_message_id: sendData?.message_id,
      intent: response.intent,
      confidence_score: response.score,
      response_text: response.draft_text,
      trigger: 'webhook_inbound',
    });

    // Mark the best draft as selected
    await supabase
      .from('sms_drafts')
      .update({ selected: true })
      .eq('message_id', inbound_message_id)
      .eq('draft_text', response.draft_text);

    return new Response(
      JSON.stringify({
        success: true,
        sent: true,
        message_id: sendData?.message_id,
        response: response.draft_text,
        intent: response.intent,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    console.error('SMS autonomous respond error:', error);
    return new Response(
      JSON.stringify({ error: error.message || 'Error generating autonomous response' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

/**
 * Generate autonomous AI response using Gemini
 */
async function generateAutonomousResponse(
  inboundMessage: string,
  history: any[],
  lead: any
): Promise<GeneratedDraft | null> {
  const geminiApiKey = Deno.env.get('GEMINI_API_KEY');

  if (!geminiApiKey) {
    // Fallback to simple response
    return generateFallbackResponse(inboundMessage, lead);
  }

  try {
    // Build conversation context
    const conversationHistory = history
      .slice(-10) // Last 10 messages for context
      .map(m => `${m.direction === 'inbound' ? 'Lead' : 'You'}: ${m.body}`)
      .join('\n');

    // Build lead context
    const leadContext = lead
      ? `Lead: ${lead.name}${lead.company ? ` at ${lead.company}` : ''}${lead.title ? ` (${lead.title})` : ''}`
      : 'Lead: Unknown';

    const systemPrompt = `You are an AI SMS assistant for a sales person. Your role is to respond to inbound SMS messages professionally and helpfully.

Rules:
1. Keep responses under 280 characters (SMS limit)
2. Use casual, conversational tone (no corporate speak)
3. Be direct and clear - one idea per message
4. Include a clear call-to-action when appropriate
5. No text speak (use proper grammar)
6. Respond quickly and move the conversation forward
7. For scheduling, suggest a call
8. For questions, give brief answers
9. For objections, acknowledge and offer next step
10. For interest, qualify and move to next step

${leadContext}

Recent conversation:
${conversationHistory || 'No previous messages'}

The lead just sent: "${inboundMessage}"

Generate a single, best response. Respond in JSON format:
{
  "response": "your response text",
  "intent": "question|objection|interest|scheduling|opt_out|other",
  "confidence": 0.0-1.0
}`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash-latest:generateContent?key=${geminiApiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: [{
            parts: [{ text: systemPrompt }]
          }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 500,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (!response.ok) {
      throw new Error(`Gemini API error: ${response.status}`);
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      throw new Error('Empty response from Gemini');
    }

    const result = JSON.parse(text.trim());

    return {
      draft_text: result.response || result.text || "Thanks for reaching out! I'll get back to you shortly.",
      intent: result.intent || 'other',
      score: result.confidence || result.score || 0.7,
    };

  } catch (error) {
    console.error('Error calling Gemini API:', error);
    return generateFallbackResponse(inboundMessage, lead);
  }
}

/**
 * Fallback response when AI is unavailable
 */
function generateFallbackResponse(inboundMessage: string, lead: any): GeneratedDraft {
  const lower = inboundMessage.toLowerCase();

  // Simple intent detection
  let intent = 'other';
  let response = '';

  if (lower.includes('stop') || lower.includes('unsubscribe') || lower.includes('remove')) {
    intent = 'opt_out';
    response = "I've noted your request. You won't receive further messages from this number.";
  } else if (lower.includes('?') || lower.includes('how') || lower.includes('what') || lower.includes('when')) {
    intent = 'question';
    response = "Thanks for your question! Let me look into this and I'll get back to you shortly with the details.";
  } else if (lower.includes('call') || lower.includes('meet') || lower.includes('schedule') || lower.includes('time')) {
    intent = 'scheduling';
    response = "Great! I'd be happy to chat. What times work best for you this week? I'm flexible Mon-Fri, 9am-6pm ET.";
  } else if (lower.includes('interested') || lower.includes('yes') || lower.includes('sure') || lower.includes('sounds good')) {
    intent = 'interest';
    response = "Awesome! I'll send over some more details. Feel free to ask any questions that come up.";
  } else if (lower.includes('busy') || lower.includes('not now') || lower.includes('later') || lower.includes('cost')) {
    intent = 'objection';
    response = "No worries at all. I'll touch base in a few weeks when timing might be better. Have a great one!";
  } else {
    response = "Thanks for reaching out! I've received your message and will get back to you shortly. Is there anything specific you'd like to know?";
  }

  return {
    draft_text: response,
    intent,
    score: 0.6,
  };
}
