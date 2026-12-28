-- ============================================================================
-- NPware Pro — Steward Shift Splits / Multi-Skill Sub-Rows
-- Safe to re-run in Supabase SQL Editor.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.steward_shift_splits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  show_id uuid NOT NULL REFERENCES public.shows(id) ON DELETE CASCADE,
  employee_id uuid REFERENCES public.crew_members(id) ON DELETE CASCADE,
  date_worked date NOT NULL,
  row_key text NOT NULL,
  entry_id uuid REFERENCES public.steward_time_entries(id) ON DELETE SET NULL,
  position_id bigint REFERENCES public.positions(id) ON DELETE SET NULL,
  split_index smallint NOT NULL DEFAULT 0,
  start_time text NULL DEFAULT NULL,
  end_time text NULL DEFAULT NULL,
  meals numeric NULL DEFAULT 0,
  st_hours numeric NOT NULL DEFAULT 0,
  ot_hours numeric NOT NULL DEFAULT 0,
  dt_hours numeric NOT NULL DEFAULT 0,
  base_rate numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'steward_shift_splits_start_time_hhmm'
      AND conrelid = 'public.steward_shift_splits'::regclass
  ) THEN
    ALTER TABLE public.steward_shift_splits
      ADD CONSTRAINT steward_shift_splits_start_time_hhmm
      CHECK (start_time IS NULL OR start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'steward_shift_splits_end_time_hhmm'
      AND conrelid = 'public.steward_shift_splits'::regclass
  ) THEN
    ALTER TABLE public.steward_shift_splits
      ADD CONSTRAINT steward_shift_splits_end_time_hhmm
      CHECK (end_time IS NULL OR end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_steward_shift_splits_show
  ON public.steward_shift_splits (show_id);

CREATE INDEX IF NOT EXISTS idx_steward_shift_splits_emp_date
  ON public.steward_shift_splits (employee_id, date_worked);

CREATE INDEX IF NOT EXISTS idx_steward_shift_splits_row_key
  ON public.steward_shift_splits (row_key);

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.steward_shift_splits TO anon, authenticated;

ALTER TABLE public.steward_shift_splits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "steward_shift_splits_all" ON public.steward_shift_splits;
CREATE POLICY "steward_shift_splits_all"
  ON public.steward_shift_splits
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

NOTIFY pgrst, 'reload schema';
