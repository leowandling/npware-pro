-- ============================================================================
-- NPware Pro — Phase 1 Step 4:
--   #16 Call Steward Parity (8-stage Payroll/Paperwork Pipeline on shows)
-- Idempotent migration (safe to re-run in Supabase SQL Editor or via MCP)
-- ============================================================================

ALTER TABLE public.shows
  ADD COLUMN IF NOT EXISTS pipeline_stage text NOT NULL DEFAULT 'dispatched';

NOTIFY pgrst, 'reload schema';
