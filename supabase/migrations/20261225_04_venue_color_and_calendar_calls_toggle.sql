-- ============================================================================
-- NPware Pro — Venue Calendar Color & Org Calendar Calls Visibility Toggle
-- Idempotent migration (safe to re-run in Supabase SQL Editor or via MCP)
-- ============================================================================

ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS calendar_color text DEFAULT '#3b82f6';

ALTER TABLE public.org_settings
  ADD COLUMN IF NOT EXISTS show_calendar_calls boolean NOT NULL DEFAULT true;

NOTIFY pgrst, 'reload schema';
