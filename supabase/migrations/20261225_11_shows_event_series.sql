-- ============================================================================
-- NPware Pro — Phase 1 Step 6:
--   #10 Multi-Venue 6th/7th-Day Exposure Radar (shows.event_series)
-- Idempotent migration (safe to re-run in Supabase SQL Editor or via MCP)
-- ============================================================================

ALTER TABLE public.shows
  ADD COLUMN IF NOT EXISTS event_series text;

CREATE INDEX IF NOT EXISTS idx_shows_event_series
  ON public.shows (event_series)
  WHERE event_series IS NOT NULL;

NOTIFY pgrst, 'reload schema';
