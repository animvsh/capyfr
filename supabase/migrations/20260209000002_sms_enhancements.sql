-- Add phone number columns to leads table
ALTER TABLE public.leads
ADD COLUMN IF NOT EXISTS phone_numbers JSONB DEFAULT '[]'::jsonb;

ALTER TABLE public.leads
ADD COLUMN IF NOT EXISTS primary_phone TEXT;

ALTER TABLE public.leads
ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN DEFAULT false;

-- Add capy_enabled to sms_conversations for per-conversation AI control
ALTER TABLE public.sms_conversations
ADD COLUMN IF NOT EXISTS capy_enabled BOOLEAN DEFAULT true;

-- Add index for phone number lookups
CREATE INDEX IF NOT EXISTS idx_leads_primary_phone
ON public.leads(primary_phone)
WHERE primary_phone IS NOT NULL;

-- Add index for capy-enabled conversations
CREATE INDEX IF NOT EXISTS idx_sms_conversations_capy_enabled
ON public.sms_conversations(capy_enabled)
WHERE capy_enabled = true;
