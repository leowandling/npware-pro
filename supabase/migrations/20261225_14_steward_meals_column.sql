-- ============================================================================
-- NPware Pro — Steward Grid # Meals Column (ANTI-07)
--   Adds nullable `meals` numeric column to `public.steward_time_entries`.
--   - Blank (NULL) by default — never auto-populated.
--   - Separate from paid Meal Penalty (`mp_hours`); NOT added into SubTot math.
-- ============================================================================

ALTER TABLE public.steward_time_entries
  ADD COLUMN IF NOT EXISTS meals numeric NULL DEFAULT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'steward_time_entries_meals_non_negative'
      AND conrelid = 'public.steward_time_entries'::regclass
  ) THEN
    ALTER TABLE public.steward_time_entries
      ADD CONSTRAINT steward_time_entries_meals_non_negative
      CHECK (meals IS NULL OR meals >= 0);
  END IF;
END $$;

COMMENT ON COLUMN public.steward_time_entries.meals IS
  'Count of meals provided/taken (# Meals tracker). Blank (NULL) by default; separate from paid meal penalty hours (mp_hours) and excluded from SubTot wage math.';

NOTIFY pgrst, 'reload schema';
