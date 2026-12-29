-- ============================================================================
-- NPware Pro â€” Performance, Foreign-Key & Status Query Indexes
-- Idempotent migration for /dispatch, /dispatch/[showId], /jobs/new, /steward/[showId]
-- Safe to run multiple times in Supabase SQL Editor or via CLI/MCP
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SHOWS: Date-range, foreign keys, status and pipeline indexes
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_shows_start_date
  ON public.shows (start_date DESC);

CREATE INDEX IF NOT EXISTS idx_shows_date_range
  ON public.shows (start_date, end_date);

CREATE INDEX IF NOT EXISTS idx_shows_status
  ON public.shows (status);

CREATE INDEX IF NOT EXISTS idx_shows_status_start_date
  ON public.shows (status, start_date DESC);

CREATE INDEX IF NOT EXISTS idx_shows_employer_id
  ON public.shows (employer_id);

CREATE INDEX IF NOT EXISTS idx_shows_employer_status
  ON public.shows (employer_id, status);

CREATE INDEX IF NOT EXISTS idx_shows_venue_id
  ON public.shows (venue_id);

CREATE INDEX IF NOT EXISTS idx_shows_owner_steward_id
  ON public.shows (owner_steward_id);

CREATE INDEX IF NOT EXISTS idx_shows_rate_sheet_id
  ON public.shows (rate_sheet_id);

CREATE INDEX IF NOT EXISTS idx_shows_contract_id
  ON public.shows (contract_id);

CREATE INDEX IF NOT EXISTS idx_shows_master_contract_id
  ON public.shows (master_contract_id);

CREATE INDEX IF NOT EXISTS idx_shows_payroll_company_id
  ON public.shows (payroll_company_id);

CREATE INDEX IF NOT EXISTS idx_shows_pipeline_stage
  ON public.shows (pipeline_stage);

-- ----------------------------------------------------------------------------
-- 2. LABOR CALLS (and SHOW CALLS): Show, active window, position & skill FKs
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_labor_calls_show_id
  ON public.labor_calls (show_id);

CREATE INDEX IF NOT EXISTS idx_labor_calls_show_active_start
  ON public.labor_calls (show_id, call_start)
  WHERE cancelled_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_labor_calls_active_call_start
  ON public.labor_calls (call_start)
  WHERE cancelled_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_labor_calls_position_id
  ON public.labor_calls (position_id);

CREATE INDEX IF NOT EXISTS idx_labor_calls_show_position
  ON public.labor_calls (show_id, position_id);

CREATE INDEX IF NOT EXISTS idx_labor_calls_required_skill_id
  ON public.labor_calls (required_skill_id);

CREATE INDEX IF NOT EXISTS idx_labor_calls_dispatch_status
  ON public.labor_calls (dispatch_status);

CREATE INDEX IF NOT EXISTS idx_labor_calls_rate_sheet_id
  ON public.labor_calls (rate_sheet_id);

CREATE INDEX IF NOT EXISTS idx_labor_calls_show_cancelled
  ON public.labor_calls (show_id, cancelled_at);

-- Idempotent check for show_calls table or alias if present in custom deployments
DO $$
BEGIN
  IF to_regclass('public.show_calls') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_show_calls_show_id ON public.show_calls (show_id)';
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'show_calls' AND column_name = 'position_id'
    ) THEN
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_show_calls_show_position ON public.show_calls (show_id, position_id)';
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'show_calls' AND column_name = 'call_date'
    ) THEN
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_show_calls_show_date ON public.show_calls (show_id, call_date)';
    END IF;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. CALL ASSIGNMENTS: Call, employee, and status composite lookups
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_call_assignments_call_id
  ON public.call_assignments (call_id);

CREATE INDEX IF NOT EXISTS idx_call_assignments_employee_id
  ON public.call_assignments (employee_id);

CREATE INDEX IF NOT EXISTS idx_call_assignments_status
  ON public.call_assignments (status);

CREATE INDEX IF NOT EXISTS idx_call_assignments_call_status
  ON public.call_assignments (call_id, status);

CREATE INDEX IF NOT EXISTS idx_call_assignments_employee_status
  ON public.call_assignments (employee_id, status);

CREATE INDEX IF NOT EXISTS idx_call_assignments_call_emp_status
  ON public.call_assignments (call_id, employee_id, status);

CREATE INDEX IF NOT EXISTS idx_call_assignments_needs_reconfirmation
  ON public.call_assignments (needs_reconfirmation)
  WHERE needs_reconfirmation = true;

-- ----------------------------------------------------------------------------
-- 4. EMPLOYEE SKILLS: Candidate matching, priority tiers, and bidirectional FKs
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_employee_skills_employee_id
  ON public.employee_skills (employee_id);

CREATE INDEX IF NOT EXISTS idx_employee_skills_skill_id
  ON public.employee_skills (skill_id);

CREATE INDEX IF NOT EXISTS idx_employee_skills_skill_emp
  ON public.employee_skills (skill_id, employee_id);

CREATE INDEX IF NOT EXISTS idx_employee_skills_emp_skill
  ON public.employee_skills (employee_id, skill_id);

CREATE INDEX IF NOT EXISTS idx_employee_skills_skill_tier
  ON public.employee_skills (skill_id, priority_tier);

-- ----------------------------------------------------------------------------
-- 5. EMPLOYEE AVAILABILITY, BLACKOUTS & TIME-OFF BLOCKS
-- ----------------------------------------------------------------------------
-- Blackouts
CREATE INDEX IF NOT EXISTS idx_employee_blackouts_employee_id
  ON public.employee_blackouts (employee_id);

CREATE INDEX IF NOT EXISTS idx_employee_blackouts_end_at
  ON public.employee_blackouts (end_at);

CREATE INDEX IF NOT EXISTS idx_employee_blackouts_emp_dates
  ON public.employee_blackouts (employee_id, start_at, end_at);

CREATE INDEX IF NOT EXISTS idx_employee_blackouts_dates
  ON public.employee_blackouts (start_at, end_at);

-- Unavailability (Single-day blocks)
CREATE INDEX IF NOT EXISTS idx_employee_unavailability_employee_id
  ON public.employee_unavailability (employee_id);

CREATE INDEX IF NOT EXISTS idx_employee_unavailability_date
  ON public.employee_unavailability (unavailable_date);

CREATE INDEX IF NOT EXISTS idx_employee_unavailability_emp_date
  ON public.employee_unavailability (employee_id, unavailable_date);

-- Recurring availability
CREATE INDEX IF NOT EXISTS idx_employee_recurring_avail_emp
  ON public.employee_recurring_availability (employee_id, day_of_week);

-- Dynamic check for employee_availability or time_off if present in schema
DO $$
BEGIN
  IF to_regclass('public.employee_availability') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_emp_avail_emp_id ON public.employee_availability (employee_id)';
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'employee_availability' AND column_name = 'start_date'
    ) THEN
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_emp_avail_dates ON public.employee_availability (employee_id, start_date, end_date)';
    END IF;
  END IF;

  IF to_regclass('public.time_off') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_time_off_emp_id ON public.time_off (employee_id)';
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'time_off' AND column_name = 'start_date'
    ) THEN
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_time_off_dates ON public.time_off (employee_id, start_date, end_date)';
    END IF;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 6. DISPATCH ACTION LOGS, NOTIFICATION LOGS & SECURITY AUDIT LOGS
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_dispatch_notifications_show_id
  ON public.dispatch_notifications (show_id);

CREATE INDEX IF NOT EXISTS idx_dispatch_notifications_show_created
  ON public.dispatch_notifications (show_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dispatch_notifications_call_id
  ON public.dispatch_notifications (call_id);

CREATE INDEX IF NOT EXISTS idx_dispatch_notifications_employee_id
  ON public.dispatch_notifications (employee_id);

-- Dynamic check for notification_logs & dispatch_action_logs if present
DO $$
BEGIN
  IF to_regclass('public.notification_logs') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_notification_logs_show_created ON public.notification_logs (show_id, created_at DESC)';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_notification_logs_call_id ON public.notification_logs (call_id)';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_notification_logs_employee_id ON public.notification_logs (employee_id)';
  END IF;

  IF to_regclass('public.dispatch_action_logs') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_dispatch_action_logs_show_created ON public.dispatch_action_logs (show_id, created_at DESC)';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'security_audit_logs' AND column_name = 'event_type'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_security_audit_logs_event_type ON public.security_audit_logs (event_type, created_at DESC)';
  ELSIF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'security_audit_logs' AND column_name = 'action'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_security_audit_logs_action ON public.security_audit_logs (action, created_at DESC)';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 7. CONTRACTS, POSITIONS, CREW & STEWARD ENTRIES (Jobs, Rates & Steward Grid)
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_contracts_employer_id
  ON public.contracts (employer_id);

CREATE INDEX IF NOT EXISTS idx_contracts_active_name
  ON public.contracts (is_active, contract_name);

CREATE INDEX IF NOT EXISTS idx_positions_skill_id
  ON public.positions (skill_id);

CREATE INDEX IF NOT EXISTS idx_positions_active_title
  ON public.positions (is_active, position_title);

CREATE INDEX IF NOT EXISTS idx_crew_members_active_name
  ON public.crew_members (active, last_name, first_name);

CREATE INDEX IF NOT EXISTS idx_crew_members_avail_911
  ON public.crew_members (available_911)
  WHERE available_911 = true;

CREATE INDEX IF NOT EXISTS idx_steward_time_entries_show_date
  ON public.steward_time_entries (show_id, date_worked);

CREATE INDEX IF NOT EXISTS idx_steward_time_entries_employee_date
  ON public.steward_time_entries (employee_id, date_worked);

CREATE INDEX IF NOT EXISTS idx_steward_time_entries_show_emp
  ON public.steward_time_entries (show_id, employee_id);

CREATE INDEX IF NOT EXISTS idx_steward_time_entries_position_id
  ON public.steward_time_entries (position_id);

-- ----------------------------------------------------------------------------
-- 8. STATS RE-ANALYSIS FOR PLANNER ACCELERATION
-- ----------------------------------------------------------------------------
ANALYZE public.shows;
ANALYZE public.labor_calls;
ANALYZE public.call_assignments;
ANALYZE public.employee_skills;
ANALYZE public.employee_blackouts;
ANALYZE public.employee_unavailability;
ANALYZE public.dispatch_notifications;
ANALYZE public.contracts;
ANALYZE public.positions;
ANALYZE public.crew_members;
ANALYZE public.steward_time_entries;
