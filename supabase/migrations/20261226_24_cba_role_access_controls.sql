-- Role-based Master CBA access controls:
-- 1. org_settings.show_cbas_to_dispatch controls whether Dispatchers can view Master CBAs and use Ask Your CBA.
-- 2. crew_members.is_committee_member grants named Executive Board / Bargaining Committee members full Master CBA access.

ALTER TABLE public.org_settings
  ADD COLUMN IF NOT EXISTS show_cbas_to_dispatch boolean NOT NULL DEFAULT true;

ALTER TABLE public.crew_members
  ADD COLUMN IF NOT EXISTS is_committee_member boolean NOT NULL DEFAULT false;

-- Idempotent compatibility guard if an `employees` table exists in another deployment
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'employees'
  ) THEN
    ALTER TABLE public.employees
      ADD COLUMN IF NOT EXISTS is_committee_member boolean NOT NULL DEFAULT false;
  END IF;
END $$;
