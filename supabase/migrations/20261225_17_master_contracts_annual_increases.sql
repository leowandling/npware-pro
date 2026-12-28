-- ============================================================================
-- NPware Pro — Master Contract Annual Wage / COLA Schedule (annual_increases_json)
--   Adds `annual_increases_json` JSONB column to `public.master_contracts`
--   so /api/parse-contract extracts multi-year annual wage increases / COLA %
--   and Clone + COLA auto-prefills child Rate Sheet renewals.
-- ============================================================================

ALTER TABLE public.master_contracts
  ADD COLUMN IF NOT EXISTS annual_increases_json jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.master_contracts.annual_increases_json IS
  'Multi-year annual wage / COLA schedule [{effective_date, year_label, percent, cpi_mode, notes}] used to auto-prefill Clone + COLA on linked child Rate Sheets.';

NOTIFY pgrst, 'reload schema';
