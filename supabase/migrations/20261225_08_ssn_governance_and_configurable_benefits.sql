-- ============================================================================
-- NPware Pro — Phase 1 Step 1:
--   #19 Admin User Security & SSN Governance
--   #20 Configurable Benefits (Levels 1-30), rules_json & Clone Annual COLA
-- Idempotent migration (safe to re-run in Supabase SQL Editor or via MCP)
-- ============================================================================

-- 1. Expand PayLevel constraints from 1..8 to 1..30 across rate sheets & skills
ALTER TABLE public.contract_level_rates
  DROP CONSTRAINT IF EXISTS contract_level_rates_level_number_check;
ALTER TABLE public.contract_level_rates
  ADD CONSTRAINT contract_level_rates_level_number_check
  CHECK (level_number >= 1 AND level_number <= 30);

ALTER TABLE public.positions
  DROP CONSTRAINT IF EXISTS positions_level_number_check;
ALTER TABLE public.positions
  ADD CONSTRAINT positions_level_number_check
  CHECK (level_number >= 1 AND level_number <= 30);

ALTER TABLE public.positions
  DROP CONSTRAINT IF EXISTS positions_default_level_check;
ALTER TABLE public.positions
  ADD CONSTRAINT positions_default_level_check
  CHECK (default_level >= 1 AND default_level <= 30);

ALTER TABLE public.rate_sheet_position_overrides
  DROP CONSTRAINT IF EXISTS rate_sheet_position_overrides_override_level_check;
ALTER TABLE public.rate_sheet_position_overrides
  ADD CONSTRAINT rate_sheet_position_overrides_override_level_check
  CHECK (override_level >= 1 AND override_level <= 30);

-- 2. #19 Admin User Security & SSN Governance
ALTER TABLE public.crew_members
  ADD COLUMN IF NOT EXISTS can_view_full_ssn boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_crew_members_elevated_roles
  ON public.crew_members (role, last_name)
  WHERE UPPER(COALESCE(role, '')) IN ('ADMIN', 'DISPATCHER', 'STEWARD');

ALTER TABLE public.org_settings
  ADD COLUMN IF NOT EXISTS ssn_mask_default boolean NOT NULL DEFAULT true;

-- 3. #20 Configurable Benefits, Global Defaults vs Contract rules_json, & COLA
ALTER TABLE public.org_settings
  ADD COLUMN IF NOT EXISTS default_rules_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS default_custom_benefits jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS rate_sheet_expiry_alert_days integer NOT NULL DEFAULT 90;

ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS rules_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS custom_benefits jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS last_cola_pct numeric;

-- Backfill rules_json from legacy parsing_rules where rules_json is still empty
UPDATE public.contracts
SET rules_json = parsing_rules
WHERE (rules_json IS NULL OR rules_json = '{}'::jsonb)
  AND parsing_rules IS NOT NULL
  AND parsing_rules <> '{}'::jsonb;

-- 4. Lightweight Security & Role Audit Log (RLS enabled)
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_crew_id uuid REFERENCES public.crew_members(id) ON DELETE SET NULL,
  target_crew_id uuid REFERENCES public.crew_members(id) ON DELETE SET NULL,
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_created_at
  ON public.security_audit_logs (created_at DESC);

ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'security_audit_logs'
      AND policyname = 'security_audit_logs_read_authenticated'
  ) THEN
    CREATE POLICY security_audit_logs_read_authenticated
      ON public.security_audit_logs
      FOR SELECT
      TO authenticated, anon
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'security_audit_logs'
      AND policyname = 'security_audit_logs_insert_authenticated'
  ) THEN
    CREATE POLICY security_audit_logs_insert_authenticated
      ON public.security_audit_logs
      FOR INSERT
      TO authenticated, anon
      WITH CHECK (true);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
