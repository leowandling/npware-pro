-- ============================================================================
-- NPware Pro — Phase 1 Step 3:
--   #1 Employer Format Memory (per-employer call sheet layout & role memory)
-- Idempotent migration (safe to re-run in Supabase SQL Editor or via MCP)
-- ============================================================================

ALTER TABLE public.employers
  ADD COLUMN IF NOT EXISTS format_memory_json jsonb NOT NULL DEFAULT '{}'::jsonb;

NOTIFY pgrst, 'reload schema';
