-- ============================================================================
-- NPware Pro — Steward Grid Compact Start & End Time Fields (ANTI-08)
--   Adds nullable 24-hour HH:MM `start_time` and `end_time` columns to
--   `public.steward_time_entries`.
--   - `start_time`: pre-filled in UI from linked labor_calls.call_start (editable).
--   - `end_time`: blank (NULL) by default — NEVER inherits dispatch 23:59 lock.
-- ============================================================================

ALTER TABLE public.steward_time_entries
  ADD COLUMN IF NOT EXISTS start_time text NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS end_time text NULL DEFAULT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'steward_time_entries_start_time_hhmm'
      AND conrelid = 'public.steward_time_entries'::regclass
  ) THEN
    ALTER TABLE public.steward_time_entries
      ADD CONSTRAINT steward_time_entries_start_time_hhmm
      CHECK (start_time IS NULL OR start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'steward_time_entries_end_time_hhmm'
      AND conrelid = 'public.steward_time_entries'::regclass
  ) THEN
    ALTER TABLE public.steward_time_entries
      ADD CONSTRAINT steward_time_entries_end_time_hhmm
      CHECK (end_time IS NULL OR end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  END IF;
END $$;

COMMENT ON COLUMN public.steward_time_entries.start_time IS
  'Actual shift start time in 24-hour HH:MM format. Defaults in UI from linked labor_calls.call_start; editable by steward.';

COMMENT ON COLUMN public.steward_time_entries.end_time IS
  'Actual shift end time in 24-hour HH:MM format. Blank (NULL) by default — never inherits dispatch 23:59 lock.';

NOTIFY pgrst, 'reload schema';
