-- Add waitlist status tracking to profiles
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS waitlist_status TEXT
DEFAULT 'pending'
CHECK (waitlist_status IN ('pending', 'approved', 'rejected'));

-- Add waitlist request timestamp
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS waitlist_requested_at TIMESTAMPTZ DEFAULT now();

-- Add approval timestamp
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

-- Add admin notes column
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS admin_notes TEXT;

-- Index for waitlist queries
CREATE INDEX IF NOT EXISTS idx_profiles_waitlist_status
ON public.profiles(waitlist_status)
WHERE waitlist_status = 'pending';

-- Migration for existing users (auto-approve onboarded users)
UPDATE public.profiles
SET
  waitlist_status = CASE
    WHEN EXISTS (SELECT 1 FROM public.approved_users WHERE LOWER(approved_users.email) = LOWER(profiles.email))
    THEN 'approved'::text
    WHEN onboarded = true
    THEN 'approved'::text
    ELSE 'pending'::text
  END,
  approved_at = CASE
    WHEN EXISTS (SELECT 1 FROM public.approved_users WHERE LOWER(approved_users.email) = LOWER(profiles.email))
    THEN created_at
    WHEN onboarded = true
    THEN created_at
    ELSE NULL
  END
WHERE waitlist_status IS NULL;
