-- ============================================================================
-- NPware Pro — Numbered Payroll Blocks (shows.payroll_periods)
--   Adds `payroll_periods` JSONB column to `public.shows` so stewards can
--   persist Payroll 1, Payroll 2, Payroll 3+ (Start Date, End Date,
--   Event / ABI ID, Active Checkbox) while staying synced with legacy
--   pay_start_1/pay_end_1/event_id_p1 & pay_start_2/pay_end_2/event_id_p2.
-- ============================================================================

ALTER TABLE public.shows
  ADD COLUMN IF NOT EXISTS payroll_periods jsonb NULL DEFAULT '[]'::jsonb;

-- Backfill existing shows that already populated pay_start_1/2 or event_id_p1/2
UPDATE public.shows
SET payroll_periods = jsonb_build_array(
  jsonb_build_object(
    'id', 1,
    'start', COALESCE(to_char(pay_start_1, 'YYYY-MM-DD'), ''),
    'end', COALESCE(to_char(pay_end_1, 'YYYY-MM-DD'), ''),
    'event_id', COALESCE(event_id_p1, ''),
    'active', false
  ),
  jsonb_build_object(
    'id', 2,
    'start', COALESCE(to_char(pay_start_2, 'YYYY-MM-DD'), ''),
    'end', COALESCE(to_char(pay_end_2, 'YYYY-MM-DD'), ''),
    'event_id', COALESCE(event_id_p2, ''),
    'active', false
  )
)
WHERE (payroll_periods IS NULL OR payroll_periods = '[]'::jsonb)
  AND (
    pay_start_1 IS NOT NULL OR pay_end_1 IS NOT NULL OR NULLIF(event_id_p1, '') IS NOT NULL OR
    pay_start_2 IS NOT NULL OR pay_end_2 IS NOT NULL OR NULLIF(event_id_p2, '') IS NOT NULL
  );

COMMENT ON COLUMN public.shows.payroll_periods IS
  'Optional numbered Payroll Blocks [{id, start, end, event_id, active}] used to scope Steward Grid Vac/benefits and ABI Quick-Entry exports.';

NOTIFY pgrst, 'reload schema';
