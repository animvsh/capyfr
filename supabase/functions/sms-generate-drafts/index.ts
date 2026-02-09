/**
 * SMS Draft Generation Handler
 * AI-powered draft reply generation using Gemini
 *
 * Environment Variables:
 * - GEMINI_API_KEY: Google Gemini API key
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Intent classification
const INTENTS = ['question', 'objection', 'interest', 'scheduling', 'opt_out', 'other'];

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: corsHeaders });
  }

  try {
    const { conversation_id, inbound_message } = await req.json();

    if (!conversation_id) {
      return new Response('Missing conversation_id', {
        status: 400,
        headers: corsHeaders,
      });
    }

    // Initialize Supabase
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get conversation context
    const { data: conversation } = await supabase
      .from('sms_conversations')
      .select(`
        *,
        leads (name, company, industry),
        campaigns (name, description)
      `)
      .eq('id', conversation_id)
      .single();

    if (!conversation) {
      return new Response('Conversation not found', {
        status: 404,
        headers: corsHeaders,
      });
    }

    // Get recent messages for context
    const { data: messages } = await supabase
      .from('sms_messages')
      .select('body, direction, created_at')
      .eq('conversation_id', conversation_id)
      .order('created_at', { ascending: false })
      .limit(10);

    // Build context for AI
    const context = {
      leadName: conversation.leads?.name || 'Prospect',
      company: conversation.leads?.company || '',
      campaign: conversation.campaigns?.name || '',
      recentMessages: (messages || []).reverse().map(m => ({
        from: m.direction === 'inbound' ? 'them' : 'me',
        text: m.body,
      })),
    };

    // If inbound_message provided, use it as the latest
    if (inbound_message) {
      context.recentMessages.push({ from: 'them', text: inbound_message });
    }

    // Call Gemini for intent classification and draft generation
    const geminiKey = Deno.env.get('GEMINI_API_KEY');
    if (!geminiKey) {
      console.warn('GEMINI_API_KEY not set, using fallback drafts');
      return new Response(
        JSON.stringify({
          drafts: generateFallbackDrafts(context),
        }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const systemPrompt = `You are an AI assistant that generates SMS replies for sales conversations.

Rules:
- Keep messages under 280 characters
- Use casual, conversational tone (no corporate speak)
- One idea per message
- Maximum 1 question per message
- Clear call-to-action
- No txt speak (use proper grammar)

Classify the intent of the last message and generate 3 draft replies.

Intents:
- question: They're asking for information
- objection: They have concerns or objections
- interest: Positive signal, interested in learning more
- scheduling: Wants to book a meeting/call
- opt_out: Wants to stop receiving messages
- other: Doesn't fit other categories

Return ONLY valid JSON in this exact format:
{
  "intent": "question|objection|interest|scheduling|opt_out|other",
  "drafts": [
    {"text": "reply 1", "reason": "why this works"},
    {"text": "reply 2", "reason": "why this works"},
    {"text": "reply 3", "reason": "why this works"}
  ]
}`;

    const userPrompt = buildPrompt(context);

    const geminiResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: systemPrompt },
              { text: userPrompt }
            ]
          }],
          generationConfig: {
            temperature: 0.8,
            maxOutputTokens: 500,
          }
        }),
      }
    );

    if (!geminiResponse.ok) {
      const error = await geminiResponse.text();
      console.error('Gemini error:', error);
      throw new Error('Gemini API error');
    }

    const geminiData = await geminiResponse.json();
    const generatedText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text || '';

    // Parse JSON from Gemini response (sometimes it wraps in markdown)
    let cleanJson = generatedText;
    const jsonMatch = cleanJson.match(/```json\s*([\s\S]*?)\s*```/) || cleanJson.match(/```\s*([\s\S]*?)\s*```/);
    if (jsonMatch) {
      cleanJson = jsonMatch[1];
    }

    const generated = JSON.parse(cleanJson);

    // Store drafts in database
    const lastMessage = messages?.[0];
    if (lastMessage) {
      const draftsToStore = generated.drafts.map((d: any, i: number) => ({
        message_id: lastMessage.id,
        draft_text: d.text,
        intent: generated.intent,
        score: 1 - (i * 0.1), // Simple scoring based on position
      }));

      await supabase.from('sms_drafts').insert(draftsToStore);
    }

    return new Response(
      JSON.stringify({
        intent: generated.intent,
        drafts: generated.drafts.map((d: any, i: number) => ({
          id: `draft-${i}`,
          draft_text: d.text,
          intent: generated.intent,
          score: 1 - (i * 0.1),
        })),
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );

  } catch (error) {
    console.error('Draft generation error:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});

function buildPrompt(context: any): string {
  let prompt = `Generate SMS replies for this conversation:\n\n`;

  if (context.leadName) {
    prompt += `Lead: ${context.leadName}`;
    if (context.company) prompt += ` at ${context.company}`;
    prompt += `\n`;
  }
  if (context.campaign) {
    prompt += `Campaign: ${context.campaign}\n`;
  }

  prompt += `\nRecent messages:\n`;
  context.recentMessages.forEach((msg: any) => {
    prompt += `${msg.from}: ${msg.text}\n`;
  });

  prompt += `\nGenerate 3 different reply options. Keep them casual and under 280 characters each.`;

  return prompt;
}

function generateFallbackDrafts(context: any) {
  return [
    {
      id: 'fallback-1',
      draft_text: 'Thanks for reaching out! Let me check and get back to you shortly.',
      intent: 'other',
      score: 0.9,
    },
    {
      id: 'fallback-2',
      draft_text: 'Great question! I\'ll look into this and respond ASAP.',
      intent: 'question',
      score: 0.8,
    },
    {
      id: 'fallback-3',
      draft_text: 'Appreciate the message! Would you like to schedule a quick call?',
      intent: 'scheduling',
      score: 0.7,
    },
  ];
}
