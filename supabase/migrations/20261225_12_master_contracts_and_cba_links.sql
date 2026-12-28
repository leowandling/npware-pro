-- ============================================================================
-- NPware Pro — Parent Contract (CBA) Hierarchy & Steward Q&A Schema
--   1. Creates public.master_contracts (Parent CBAs with clauses_json & default_rules_json)
--   2. Re-points public.contracts.parent_contract_id FK -> public.master_contracts(id)
--   3. Adds performance indexes and RLS policies
-- Idempotent migration (safe to re-run in Supabase SQL Editor or via MCP)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.master_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  local_id uuid,
  employer_id uuid REFERENCES public.employers(id) ON DELETE SET NULL,
  title text NOT NULL,
  contract_start_date date,
  contract_end_date date,
  clauses_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  default_rules_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text,
  is_test boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Ensure nullable parent_contract_id column exists on child Rate Sheets (contracts)
ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS parent_contract_id uuid;

-- Re-point parent_contract_id foreign key from legacy self-FK to public.master_contracts(id)
ALTER TABLE public.contracts
  DROP CONSTRAINT IF EXISTS contracts_parent_contract_id_fkey;

ALTER TABLE public.contracts
  ADD CONSTRAINT contracts_parent_contract_id_fkey
  FOREIGN KEY (parent_contract_id)
  REFERENCES public.master_contracts(id)
  ON DELETE SET NULL;

-- Performance indexes
CREATE INDEX IF NOT EXISTS idx_master_contracts_employer_id
  ON public.master_contracts (employer_id);

CREATE INDEX IF NOT EXISTS idx_master_contracts_end_date
  ON public.master_contracts (contract_end_date);

CREATE INDEX IF NOT EXISTS idx_master_contracts_is_test
  ON public.master_contracts (is_test)
  WHERE is_test = true;

CREATE INDEX IF NOT EXISTS idx_contracts_parent_contract_id
  ON public.contracts (parent_contract_id)
  WHERE parent_contract_id IS NOT NULL;

-- Expose to Data API & enable Row-Level Security
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.master_contracts TO anon, authenticated;

ALTER TABLE public.master_contracts ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'master_contracts'
      AND policyname = 'master_contracts_select_all'
  ) THEN
    CREATE POLICY master_contracts_select_all
      ON public.master_contracts
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'master_contracts'
      AND policyname = 'master_contracts_write_all'
  ) THEN
    CREATE POLICY master_contracts_write_all
      ON public.master_contracts
      FOR ALL
      TO anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
