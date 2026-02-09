-- SMS Messaging System Migration
-- Creates tables for SMS conversations, messages, drafts, and Twilio number management
-- Date: February 7, 2026

-- Enable UUID extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- SMS CONVERSATIONS
-- ============================================
CREATE TABLE IF NOT EXISTS sms_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES leads(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  phone_number TEXT NOT NULL,
  twilio_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'blocked')),
  trust_level TEXT NOT NULL DEFAULT 'normal' CHECK (trust_level IN ('locked', 'normal', 'trusted', 'vip')),
  autonomy_mode TEXT NOT NULL DEFAULT 'manual' CHECK (autonomy_mode IN ('manual', 'assisted', 'autonomous')),
  last_message_at TIMESTAMPTZ,
  last_inbound_at TIMESTAMPTZ,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add RLS policies for sms_conversations
ALTER TABLE sms_conversations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own SMS conversations"
  ON sms_conversations FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own SMS conversations"
  ON sms_conversations FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own SMS conversations"
  ON sms_conversations FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own SMS conversations"
  ON sms_conversations FOR DELETE
  USING (auth.uid() = user_id);

-- ============================================
-- SMS MESSAGES
-- ============================================
CREATE TABLE IF NOT EXISTS sms_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES sms_conversations(id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'delivered', 'failed', 'undelivered')),
  twilio_message_id TEXT UNIQUE,
  twilio_status TEXT,
  body TEXT NOT NULL,
  intent TEXT CHECK (intent IN ('question', 'objection', 'interest', 'scheduling', 'opt_out', 'other')),
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add RLS policies for sms_messages
ALTER TABLE sms_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view SMS messages in their conversations"
  ON sms_messages FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM sms_conversations
      WHERE sms_conversations.id = sms_messages.conversation_id
      AND sms_conversations.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert SMS messages in their conversations"
  ON sms_messages FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM sms_conversations
      WHERE sms_conversations.id = sms_messages.conversation_id
      AND sms_conversations.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update SMS messages in their conversations"
  ON sms_messages FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM sms_conversations
      WHERE sms_conversations.id = sms_messages.conversation_id
      AND sms_conversations.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete SMS messages in their conversations"
  ON sms_messages FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM sms_conversations
      WHERE sms_conversations.id = sms_messages.conversation_id
      AND sms_conversations.user_id = auth.uid()
    )
  );

-- ============================================
-- SMS DRAFTS (AI-generated replies)
-- ============================================
CREATE TABLE IF NOT EXISTS sms_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID REFERENCES sms_messages(id) ON DELETE CASCADE,
  draft_text TEXT NOT NULL,
  intent TEXT,
  score FLOAT,
  selected BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add RLS policies for sms_drafts
ALTER TABLE sms_drafts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view drafts for their messages"
  ON sms_drafts FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM sms_messages sm
      JOIN sms_conversations sc ON sc.id = sm.conversation_id
      WHERE sm.id = sms_drafts.message_id
      AND sc.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert drafts for their messages"
  ON sms_drafts FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM sms_messages sm
      JOIN sms_conversations sc ON sc.id = sm.conversation_id
      WHERE sm.id = sms_drafts.message_id
      AND sc.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update drafts for their messages"
  ON sms_drafts FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM sms_messages sm
      JOIN sms_conversations sc ON sc.id = sm.conversation_id
      WHERE sm.id = sms_drafts.message_id
      AND sc.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete drafts for their messages"
  ON sms_drafts FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM sms_messages sm
      JOIN sms_conversations sc ON sc.id = sm.conversation_id
      WHERE sm.id = sms_drafts.message_id
      AND sc.user_id = auth.uid()
    )
  );

-- ============================================
-- TWILIO NUMBERS (number pool)
-- ============================================
CREATE TABLE IF NOT EXISTS twilio_numbers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_number TEXT UNIQUE NOT NULL,
  friendly_name TEXT,
  capabilities JSONB DEFAULT '{"sms": true, "mms": false}'::jsonb,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled', 'error')),
  health_score FLOAT DEFAULT 100,
  messages_sent_24h INTEGER DEFAULT 0,
  messages_sent_7d INTEGER DEFAULT 0,
  error_rate FLOAT DEFAULT 0,
  last_error_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add RLS policies for twilio_numbers (admin/service access only)
ALTER TABLE twilio_numbers ENABLE ROW LEVEL SECURITY;

-- Service role can do everything
CREATE POLICY "Service role can manage Twilio numbers"
  ON twilio_numbers FOR ALL
  USING (auth.jwt()->>'role' = 'service_role');

-- Authenticated users can read active numbers
CREATE POLICY "Authenticated users can view active Twilio numbers"
  ON twilio_numbers FOR SELECT
  USING (auth.role() = 'authenticated');

-- ============================================
-- SMS ANALYTICS
-- ============================================
CREATE TABLE IF NOT EXISTS sms_analytics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date DATE DEFAULT CURRENT_DATE,
  twilio_number_id UUID REFERENCES twilio_numbers(id) ON DELETE SET NULL,
  total_sent INTEGER DEFAULT 0,
  total_delivered INTEGER DEFAULT 0,
  total_failed INTEGER DEFAULT 0,
  delivery_rate FLOAT,
  avg_delivery_time INTERVAL,
  error_breakdown JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add RLS policies for sms_analytics
ALTER TABLE sms_analytics ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role can manage SMS analytics"
  ON sms_analytics FOR ALL
  USING (auth.jwt()->>'role' = 'service_role');

CREATE POLICY "Authenticated users can view SMS analytics"
  ON sms_analytics FOR SELECT
  USING (auth.role() = 'authenticated');

-- ============================================
-- SMS RATE LIMITS
-- ============================================
CREATE TABLE IF NOT EXISTS sms_rate_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope TEXT NOT NULL CHECK (scope IN ('global', 'number', 'lead', 'campaign')),
  scope_id UUID,
  count INTEGER DEFAULT 0,
  window_start TIMESTAMPTZ DEFAULT NOW(),
  window_end TIMESTAMPTZ DEFAULT NOW() + INTERVAL '1 day',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add RLS policies for sms_rate_limits
ALTER TABLE sms_rate_limits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role can manage rate limits"
  ON sms_rate_limits FOR ALL
  USING (auth.jwt()->>'role' = 'service_role');

CREATE POLICY "Authenticated users can view rate limits"
  ON sms_rate_limits FOR SELECT
  USING (auth.role() = 'authenticated');

-- ============================================
-- SMS OPT-OUTS
-- ============================================
CREATE TABLE IF NOT EXISTS sms_opt_outs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_number TEXT UNIQUE NOT NULL,
  opted_out_at TIMESTAMPTZ DEFAULT NOW(),
  reason TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add RLS policies for sms_opt_outs
ALTER TABLE sms_opt_outs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role can manage opt-outs"
  ON sms_opt_outs FOR ALL
  USING (auth.jwt()->>'role' = 'service_role');

CREATE POLICY "Authenticated users can view opt-outs"
  ON sms_opt_outs FOR SELECT
  USING (auth.role() = 'authenticated');

-- ============================================
-- INDEXES
-- ============================================

-- sms_conversations indexes
CREATE INDEX IF NOT EXISTS idx_sms_conversations_user ON sms_conversations(user_id);
CREATE INDEX IF NOT EXISTS idx_sms_conversations_lead ON sms_conversations(lead_id);
CREATE INDEX IF NOT EXISTS idx_sms_conversations_campaign ON sms_conversations(campaign_id);
CREATE INDEX IF NOT EXISTS idx_sms_conversations_status ON sms_conversations(status);
CREATE INDEX IF NOT EXISTS idx_sms_conversations_last_message ON sms_conversations(last_message_at DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_sms_conversations_phone ON sms_conversations(phone_number);

-- sms_messages indexes
CREATE INDEX IF NOT EXISTS idx_sms_messages_conversation ON sms_messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_sms_messages_twilio_id ON sms_messages(twilio_message_id);
CREATE INDEX IF NOT EXISTS idx_sms_messages_status ON sms_messages(status);
CREATE INDEX IF NOT EXISTS idx_sms_messages_direction ON sms_messages(direction);
CREATE INDEX IF NOT EXISTS idx_sms_messages_created_at ON sms_messages(created_at DESC);

-- sms_drafts indexes
CREATE INDEX IF NOT EXISTS idx_sms_drafts_message ON sms_drafts(message_id);
CREATE INDEX IF NOT EXISTS idx_sms_drafts_selected ON sms_drafts(selected) WHERE selected = TRUE;

-- twilio_numbers indexes
CREATE INDEX IF NOT EXISTS idx_twilio_numbers_status ON twilio_numbers(status);
CREATE INDEX IF NOT EXISTS idx_twilio_numbers_health ON twilio_numbers(health_score DESC);

-- sms_analytics indexes
CREATE INDEX IF NOT EXISTS idx_sms_analytics_date ON sms_analytics(date DESC);
CREATE INDEX IF NOT EXISTS idx_sms_analytics_number ON sms_analytics(twilio_number_id);

-- sms_rate_limits indexes
CREATE INDEX IF NOT EXISTS idx_rate_limits_scope ON sms_rate_limits(scope, scope_id);
CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON sms_rate_limits(window_end);

-- sms_opt_outs indexes
CREATE INDEX IF NOT EXISTS idx_opt_outs_phone ON sms_opt_outs(phone_number);

-- ============================================
-- TRIGGERS
-- ============================================

-- Update updated_at on sms_conversations
CREATE OR REPLACE FUNCTION update_sms_conversations_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_sms_conversations_updated_at
  BEFORE UPDATE ON sms_conversations
  FOR EACH ROW
  EXECUTE FUNCTION update_sms_conversations_updated_at();

-- ============================================
-- FUNCTIONS
-- ============================================

-- Function to get or create SMS conversation for a phone number
CREATE OR REPLACE FUNCTION get_or_create_sms_conversation(
  p_user_id UUID,
  p_phone_number TEXT,
  p_lead_id UUID DEFAULT NULL,
  p_campaign_id UUID DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
  v_conversation_id UUID;
  v_twilio_number TEXT;
BEGIN
  -- Get a healthy Twilio number (round-robin for now)
  SELECT phone_number INTO v_twilio_number
  FROM twilio_numbers
  WHERE status = 'active'
  AND health_score >= 70
  ORDER BY last_used_at ASC NULLS FIRST
  LIMIT 1;

  IF v_twilio_number IS NULL THEN
    RAISE EXCEPTION 'No available Twilio numbers';
  END IF;

  -- Try to find existing conversation
  SELECT id INTO v_conversation_id
  FROM sms_conversations
  WHERE user_id = p_user_id
  AND phone_number = p_phone_number
  AND status = 'active'
  LIMIT 1;

  -- If not found, create new conversation
  IF v_conversation_id IS NULL THEN
    INSERT INTO sms_conversations (user_id, lead_id, campaign_id, phone_number, twilio_number)
    VALUES (p_user_id, p_lead_id, p_campaign_id, p_phone_number, v_twilio_number)
    RETURNING id INTO v_conversation_id;
  END IF;

  RETURN v_conversation_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute to authenticated users
GRANT EXECUTE ON FUNCTION get_or_create_sms_conversation TO authenticated;

-- Function to check if phone number is opted out
CREATE OR REPLACE FUNCTION is_sms_opted_out(p_phone_number TEXT)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM sms_opt_outs
    WHERE phone_number = p_phone_number
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION is_sms_opted_out TO authenticated;

-- Function to add phone to opt-out list
CREATE OR REPLACE FUNCTION add_sms_opt_out(
  p_phone_number TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
  v_opt_out_id UUID;
BEGIN
  INSERT INTO sms_opt_outs (phone_number, reason)
  VALUES (p_phone_number, p_reason)
  ON CONFLICT (phone_number) DO UPDATE SET
    reason = COALESCE(EXCLUDED.reason, sms_opt_outs.reason),
    opted_out_at = NOW()
  RETURNING id INTO v_opt_out_id;

  RETURN v_opt_out_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION add_sms_opt_out TO authenticated;

-- Function to increment rate limit counter
CREATE OR REPLACE FUNCTION increment_rate_limit(
  p_scope TEXT,
  p_scope_id UUID DEFAULT NULL
)
RETURNS INTEGER AS $$
DECLARE
  v_count INTEGER;
  v_window_start TIMESTAMPTZ;
  v_window_end TIMESTAMPTZ;
BEGIN
  v_window_start := date_trunc('day', NOW());
  v_window_end := v_window_start + INTERVAL '1 day';

  -- Insert or update rate limit counter
  INSERT INTO sms_rate_limits (scope, scope_id, count, window_start, window_end)
  VALUES (p_scope, p_scope_id, 1, v_window_start, v_window_end)
  ON CONFLICT (scope, scope_id, window_start) DO UPDATE SET
    count = sms_rate_limits.count + 1
  RETURNING count INTO v_count;

  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION increment_rate_limit TO authenticated;

-- ============================================
-- COMMENTS
-- ============================================

COMMENT ON TABLE sms_conversations IS 'SMS conversations between users and leads via Twilio';
COMMENT ON TABLE sms_messages IS 'Individual SMS messages sent/received';
COMMENT ON TABLE sms_drafts IS 'AI-generated draft replies for SMS messages';
COMMENT ON TABLE twilio_numbers IS 'Pool of Twilio phone numbers for sending SMS';
COMMENT ON TABLE sms_analytics IS 'Daily analytics for SMS delivery rates and performance';
COMMENT ON TABLE sms_rate_limits IS 'Rate limiting for SMS sending to prevent spam';
COMMENT ON TABLE sms_opt_outs IS 'Phone numbers that have opted out of SMS messages';

COMMENT ON COLUMN sms_conversations.trust_level IS 'Trust level for autonomy: locked, normal, trusted, vip';
COMMENT ON COLUMN sms_conversations.autonomy_mode IS 'Autonomy mode: manual, assisted, autonomous';
COMMENT ON COLUMN twilio_numbers.health_score IS 'Health score (0-100) for number reputation tracking';
