-- ============================================================================
-- NPware Pro — Customizable Employer Cover Sheet Footer & Printable Rate Sheets
--   1. Adds configurable cover sheet text fields & local holidays list on
--      public.org_settings (scoped per org_id / local_id).
--   2. Adds optional per-rate-sheet cover sheet text overrides and
--      print_template_style ('level_schedule' | 'department_performance')
--      on public.contracts.
-- ============================================================================

-- 1. Organization-level report & cover sheet defaults (scoped to org_id / local_id)
ALTER TABLE public.org_settings
  ADD COLUMN IF NOT EXISTS cover_sheet_certification_text text,
  ADD COLUMN IF NOT EXISTS cover_sheet_payment_instruction text,
  ADD COLUMN IF NOT EXISTS local_holidays text[];

-- 2. Rate-sheet-level optional cover sheet text overrides + print template style
ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS cover_sheet_certification_text text,
  ADD COLUMN IF NOT EXISTS cover_sheet_payment_instruction text,
  ADD COLUMN IF NOT EXISTS print_template_style text NOT NULL DEFAULT 'level_schedule';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'contracts_print_template_style_check'
      AND conrelid = 'public.contracts'::regclass
  ) THEN
    ALTER TABLE public.contracts
      ADD CONSTRAINT contracts_print_template_style_check
      CHECK (
        print_template_style IN (
          'level_schedule',
          'department_performance'
        )
      );
  END IF;
END $$;
