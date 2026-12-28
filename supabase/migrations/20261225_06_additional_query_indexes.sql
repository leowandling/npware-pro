-- ============================================================================
-- NPware Pro — Additional Performance Indexes for Calendar, Dispatch & Steward
-- Idempotent migration (safe to re-run in Supabase SQL Editor or via MCP)
-- Complements 20261225_05_performance_indexes.sql
-- ============================================================================

-- Ensure core show/call/assignment lookup indexes exist
CREATE INDEX IF NOT EXISTS idx_labor_calls_show_id
  ON public.labor_calls (show_id);

CREATE INDEX IF NOT EXISTS idx_call_assignments_call_id
  ON public.call_assignments (call_id);

CREATE INDEX IF NOT EXISTS idx_call_assignments_employee_id
  ON public.call_assignments (employee_id);

CREATE INDEX IF NOT EXISTS idx_shows_start_date
  ON public.shows (start_date DESC);

-- Calendar & conflict-window range scans on active labor_calls by call_start
CREATE INDEX IF NOT EXISTS idx_labor_calls_active_call_start
  ON public.labor_calls (call_start)
  WHERE cancelled_at IS NULL;

-- Steward 6th/7th consecutive-day lookups & unindexed FK on 106k+ row table
CREATE INDEX IF NOT EXISTS idx_steward_time_entries_employee_date
  ON public.steward_time_entries (employee_id, date_worked);

-- Unindexed foreign keys on shows used by Jobs/Dispatch/Calendar filters
CREATE INDEX IF NOT EXISTS idx_shows_venue_id
  ON public.shows (venue_id);

CREATE INDEX IF NOT EXISTS idx_shows_owner_steward_id
  ON public.shows (owner_steward_id);

-- Candidate pool blackout lookups
CREATE INDEX IF NOT EXISTS idx_employee_blackouts_end_at
  ON public.employee_blackouts (end_at);

CREATE INDEX IF NOT EXISTS idx_employee_blackouts_employee_id
  ON public.employee_blackouts (employee_id);

ANALYZE public.shows;
ANALYZE public.labor_calls;
ANALYZE public.call_assignments;
ANALYZE public.steward_time_entries;
ANALYZE public.employee_blackouts;
