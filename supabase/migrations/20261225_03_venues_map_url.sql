-- ============================================================================
-- NPware Pro — Google Maps Support on Venues
-- Idempotent migration (safe to re-run in Supabase SQL Editor or via MCP)
-- ============================================================================

ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS map_url text,
  ADD COLUMN IF NOT EXISTS latitude numeric,
  ADD COLUMN IF NOT EXISTS longitude numeric;

NOTIFY pgrst, 'reload schema';
