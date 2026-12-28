-- ============================================================================
-- NPware Pro — Performance Indexes for Jobs, Dispatch, Steward & Calendar
-- Idempotent migration (safe to re-run in Supabase SQL Editor or via MCP)
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_labor_calls_show_id
  ON public.labor_calls (show_id);

CREATE INDEX IF NOT EXISTS idx_labor_calls_show_active_start
  ON public.labor_calls (show_id, call_start)
  WHERE cancelled_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_call_assignments_call_id
  ON public.call_assignments (call_id);

CREATE INDEX IF NOT EXISTS idx_call_assignments_employee_id
  ON public.call_assignments (employee_id);

CREATE INDEX IF NOT EXISTS idx_shows_start_date
  ON public.shows (start_date DESC);

CREATE INDEX IF NOT EXISTS idx_shows_date_range
  ON public.shows (start_date, end_date);

CREATE INDEX IF NOT EXISTS idx_steward_time_entries_show_date
  ON public.steward_time_entries (show_id, date_worked);

CREATE INDEX IF NOT EXISTS idx_show_messages_show_created
  ON public.show_messages (show_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_contract_level_rates_contract_level
  ON public.contract_level_rates (contract_id, level_number);

CREATE INDEX IF NOT EXISTS idx_rate_sheet_pos_overrides_rs_pos
  ON public.rate_sheet_position_overrides (rate_sheet_id, position_id);

ANALYZE public.shows;
ANALYZE public.labor_calls;
ANALYZE public.call_assignments;
ANALYZE public.steward_time_entries;
