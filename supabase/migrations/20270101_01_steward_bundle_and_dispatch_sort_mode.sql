-- ============================================================================
-- NPware Pro — Steward Single-RPC Show Bundle & Org Dispatch Sort Mode
-- ============================================================================

-- 1. Future-proof org-level Dispatch Order setting ('SENIORITY' | 'CALL_LIST')
ALTER TABLE public.org_settings
  ADD COLUMN IF NOT EXISTS dispatch_sort_mode text NOT NULL DEFAULT 'SENIORITY';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_org_settings_dispatch_sort_mode'
      AND conrelid = 'public.org_settings'::regclass
  ) THEN
    ALTER TABLE public.org_settings
      ADD CONSTRAINT chk_org_settings_dispatch_sort_mode
      CHECK (dispatch_sort_mode IN ('SENIORITY', 'CALL_LIST'));
  END IF;
END $$;

-- 2. Consolidated single-RPC Steward Show Bundle
-- Returns shows, labor_calls, call_assignments + crew_members (with sen_number),
-- steward_time_entries, steward_shift_splits, contracts/rate_sheets,
-- positions, skills, and org_settings in a single round-trip.
CREATE OR REPLACE FUNCTION public.get_steward_show_bundle(p_show_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'show', (
      SELECT jsonb_build_object(
        'id', s.id, 'project_name', s.project_name, 'event_series', s.event_series,
        'job_number', s.job_number, 'status', s.status, 'start_date', s.start_date,
        'end_date', s.end_date, 'employer_id', s.employer_id, 'venue_id', s.venue_id,
        'master_contract_id', s.master_contract_id, 'rate_sheet_id', s.rate_sheet_id,
        'contract_id', s.contract_id, 'report_col_labels', s.report_col_labels,
        'payroll_periods', s.payroll_periods, 'pay_start_1', s.pay_start_1,
        'pay_end_1', s.pay_end_1, 'event_id_p1', s.event_id_p1,
        'pay_start_2', s.pay_start_2, 'pay_end_2', s.pay_end_2, 'event_id_p2', s.event_id_p2,
        'venues', (SELECT jsonb_build_object('venue_name', v.venue_name) FROM public.venues v WHERE v.id = s.venue_id),
        'employers', (SELECT jsonb_build_object('id', e.id, 'legal_name', e.legal_name) FROM public.employers e WHERE e.id = s.employer_id),
        'rate_sheet', CASE WHEN s.rate_sheet_id IS NULL THEN NULL ELSE jsonb_build_object(
          'contract_level_rates', COALESCE((SELECT jsonb_agg(jsonb_build_object('contract_id', r.contract_id, 'level_number', r.level_number, 'base_pay_rate', r.base_pay_rate, 'show_call_rate', r.show_call_rate)) FROM public.contract_level_rates r WHERE r.contract_id = s.rate_sheet_id), '[]'::jsonb),
          'rate_sheet_position_overrides', COALESCE((SELECT jsonb_agg(jsonb_build_object('rate_sheet_id', o.rate_sheet_id, 'position_id', o.position_id, 'override_level', o.override_level, 'override_hourly_rate', o.override_hourly_rate)) FROM public.rate_sheet_position_overrides o WHERE o.rate_sheet_id = s.rate_sheet_id), '[]'::jsonb)
        ) END,
        'contract', CASE WHEN s.contract_id IS NULL THEN NULL ELSE jsonb_build_object(
          'contract_level_rates', COALESCE((SELECT jsonb_agg(jsonb_build_object('contract_id', r.contract_id, 'level_number', r.level_number, 'base_pay_rate', r.base_pay_rate, 'show_call_rate', r.show_call_rate)) FROM public.contract_level_rates r WHERE r.contract_id = s.contract_id), '[]'::jsonb),
          'rate_sheet_position_overrides', COALESCE((SELECT jsonb_agg(jsonb_build_object('rate_sheet_id', o.rate_sheet_id, 'position_id', o.position_id, 'override_level', o.override_level, 'override_hourly_rate', o.override_hourly_rate)) FROM public.rate_sheet_position_overrides o WHERE o.rate_sheet_id = s.contract_id), '[]'::jsonb)
        ) END
      ) FROM public.shows s WHERE s.id = p_show_id
    ),
    'time_entries', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', t.id, 'show_id', t.show_id, 'employee_id', t.employee_id, 'position_id', t.position_id,
        'date_worked', t.date_worked, 'start_time', t.start_time, 'end_time', t.end_time,
        'level_number', t.level_number, 'base_rate', t.base_rate, 'show_call_rate', t.show_call_rate,
        'st_hours', t.st_hours, 'ot_hours', t.ot_hours, 'dt_hours', t.dt_hours, 'meals', t.meals,
        'hdr_hours', t.hdr_hours, 'mp_hours', t.mp_hours, 'num_show_calls', t.num_show_calls,
        'num_ext_shows', t.num_ext_shows, 'attendance_status', t.attendance_status, 'late_minutes', t.late_minutes,
        'special_rate', t.special_rate, 'special_rate_hours', t.special_rate_hours,
        'sp_sho1_hours', t.sp_sho1_hours, 'sp_sho1_rate', t.sp_sho1_rate,
        'sp_sho2_hours', t.sp_sho2_hours, 'sp_sho2_rate', t.sp_sho2_rate,
        'special_rate2', t.special_rate2, 'special_rate2_hours', t.special_rate2_hours,
        'ta_rate1', t.ta_rate1, 'ta_rate1_hours', t.ta_rate1_hours, 'ta_rate_spec', t.ta_rate_spec,
        'crew_members', (
          SELECT jsonb_build_object(
            'id', cm.id, 'first_name', cm.first_name, 'last_name', cm.last_name,
            'full_name', cm.full_name, 'sen_number', cm.sen_number,
            'phone', cm.phone, 'last4_ssn', cm.last4_ssn
          ) FROM public.crew_members cm WHERE cm.id = t.employee_id
        )
      )) FROM public.steward_time_entries t WHERE t.show_id = p_show_id
    ), '[]'::jsonb),
    'labor_calls', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', lc.id, 'show_id', lc.show_id, 'position_id', lc.position_id, 'call_phase', lc.call_phase,
        'call_start', lc.call_start, 'call_end', lc.call_end, 'headcount_needed', lc.headcount_needed,
        'resolved_level', lc.resolved_level, 'base_pay_rate', lc.base_pay_rate,
        'archived_position_title', lc.archived_position_title,
        'call_assignments', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', ca.id, 'call_id', ca.call_id, 'employee_id', ca.employee_id, 'status', ca.status,
          'crew_members', (
            SELECT jsonb_build_object(
              'id', cm.id, 'first_name', cm.first_name, 'last_name', cm.last_name,
              'full_name', cm.full_name, 'sen_number', cm.sen_number,
              'phone', cm.phone, 'last4_ssn', cm.last4_ssn
            ) FROM public.crew_members cm WHERE cm.id = ca.employee_id
          )
        )) FROM public.call_assignments ca WHERE ca.call_id = lc.id), '[]'::jsonb)
      ) ORDER BY lc.call_start) FROM public.labor_calls lc WHERE lc.show_id = p_show_id AND lc.cancelled_at IS NULL
    ), '[]'::jsonb),
    'shift_splits', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', sp.id, 'row_key', sp.row_key, 'show_id', sp.show_id, 'employee_id', sp.employee_id,
        'date_worked', sp.date_worked, 'entry_id', sp.entry_id, 'position_id', sp.position_id,
        'split_index', sp.split_index, 'start_time', sp.start_time, 'end_time', sp.end_time,
        'meals', sp.meals, 'st_hours', sp.st_hours, 'ot_hours', sp.ot_hours, 'dt_hours', sp.dt_hours,
        'hdr_hours', sp.hdr_hours, 'mp_hours', sp.mp_hours, 'num_show_calls', sp.num_show_calls,
        'show_call_rate', sp.show_call_rate, 'num_ext_shows', sp.num_ext_shows, 'base_rate', sp.base_rate
      ) ORDER BY sp.split_index ASC) FROM public.steward_shift_splits sp WHERE sp.show_id = p_show_id
    ), '[]'::jsonb),
    'contracts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', c.id, 'parent_contract_id', c.parent_contract_id, 'contract_name', c.contract_name,
        'is_active', c.is_active, 'contract_end_date', c.contract_end_date,
        'vac_plan_rate', c.vac_plan_rate, 'flex_plan_rate', c.flex_plan_rate,
        'ret_plan_rate', c.ret_plan_rate, 'dues_rate', c.dues_rate,
        'meal_penalty_trigger_hours', c.meal_penalty_trigger_hours,
        'turnaround_window_hours', c.turnaround_window_hours,
        'rules_json', c.rules_json, 'parsing_rules', c.parsing_rules, 'notes', c.notes
      ) ORDER BY c.contract_name) FROM public.contracts c
    ), '[]'::jsonb),
    'positions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'position_title', p.position_title, 'level_number', p.level_number
      ) ORDER BY p.position_title) FROM public.positions p
    ), '[]'::jsonb),
    'skills', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', sk.id, 'skill_name', sk.skill_name, 'skill_code', sk.skill_code, 'level_number', sk.level_number
      ) ORDER BY sk.skill_name) FROM public.skills sk WHERE sk.active IS DISTINCT FROM false
    ), '[]'::jsonb),
    'org_settings', (
      SELECT jsonb_build_object(
        'org_name', o.org_name,
        'hdr_multiplier', o.hdr_multiplier,
        'dispatch_sort_mode', COALESCE(o.dispatch_sort_mode, 'SENIORITY'),
        'default_call_end_time', o.default_call_end_time,
        'member_label', o.member_label,
        'enable_all_hands_toggle', o.enable_all_hands_toggle
      ) FROM public.org_settings o LIMIT 1
    )
  );
$$;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_steward_show_bundle(uuid) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
