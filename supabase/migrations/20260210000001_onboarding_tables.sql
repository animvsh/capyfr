-- Create waitlist table
CREATE TABLE IF NOT EXISTS waitlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  company TEXT,
  use_case TEXT,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create onboarding_submissions table
CREATE TABLE IF NOT EXISTS onboarding_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id),
  email TEXT NOT NULL,
  product_url TEXT,
  product_name TEXT,
  product_description TEXT,
  target_industries JSONB DEFAULT '[]',
  target_company_sizes JSONB DEFAULT '[]',
  target_titles JSONB DEFAULT '[]',
  target_locations JSONB DEFAULT '[]',
  pain_points TEXT,
  company_name TEXT,
  company_size TEXT,
  current_methods TEXT,
  status TEXT DEFAULT 'pending',
  submitted_at TIMESTAMPTZ DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES auth.users(id)
);

-- Create icp_profiles table
CREATE TABLE IF NOT EXISTS icp_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id),
  profile_name TEXT,
  target_industries JSONB DEFAULT '[]',
  target_company_sizes JSONB DEFAULT '[]',
  target_titles JSONB DEFAULT '[]',
  target_locations JSONB DEFAULT '[]',
  pain_points TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create admin_whitelist table
CREATE TABLE IF NOT EXISTS admin_whitelist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  role TEXT DEFAULT 'admin',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insert primary admin
INSERT INTO admin_whitelist (email, role)
VALUES ('aalang@ucsc.edu', 'super_admin')
ON CONFLICT (email) DO NOTHING;

-- RLS Policies
ALTER TABLE waitlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE icp_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_whitelist ENABLE ROW LEVEL SECURITY;

-- Service role full access
CREATE POLICY "Service role full access on waitlist" ON waitlist FOR ALL USING (auth.jwt()->>'role' = 'service_role');
CREATE POLICY "Service role full access on onboarding" ON onboarding_submissions FOR ALL USING (auth.jwt()->>'role' = 'service_role');
CREATE POLICY "Service role full access on icp_profiles" ON icp_profiles FOR ALL USING (auth.jwt()->>'role' = 'service_role');
CREATE POLICY "Service role full access on admin_whitelist" ON admin_whitelist FOR ALL USING (auth.jwt()->>'role' = 'service_role');

-- Admin read/write access
CREATE POLICY "Admin access on waitlist" ON waitlist FOR ALL USING (
  EXISTS (SELECT 1 FROM admin_whitelist WHERE admin_whitelist.email = auth.jwt()->>'email')
);
CREATE POLICY "Admin access on onboarding" ON onboarding_submissions FOR ALL USING (
  EXISTS (SELECT 1 FROM admin_whitelist WHERE admin_whitelist.email = auth.jwt()->>'email')
);
CREATE POLICY "Admin access on icp_profiles" ON icp_profiles FOR SELECT USING (
  EXISTS (SELECT 1 FROM admin_whitelist WHERE admin_whitelist.email = auth.jwt()->>'email')
);

-- Public can insert to waitlist
CREATE POLICY "Public insert waitlist" ON waitlist FOR INSERT WITH CHECK (true);
CREATE POLICY "Public read waitlist own email" ON waitlist FOR SELECT USING (email = auth.jwt()->>'email');

-- Users can read/write their own data
CREATE POLICY "User own onboarding" ON onboarding_submissions FOR ALL USING (user_id = auth.uid());
CREATE POLICY "User own icp_profiles" ON icp_profiles FOR ALL USING (user_id = auth.uid());
