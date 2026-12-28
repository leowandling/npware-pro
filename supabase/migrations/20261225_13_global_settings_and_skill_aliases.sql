-- ============================================================================
-- NPware Pro — Shared Global Settings (admin_global_settings) & Skill Aliases
--   1. Creates public.admin_global_settings (local-wide rules_json baseline,
--      23:59 call lock, venue/employer prefix stripping settings)
--   2. Creates public.skill_aliases (canonical synonym dictionary shared by
--      /api/parse-ratesheet, /api/parse-callsheet, and Admin Global Console)
--   3. Seeds baseline defaults idempotently & enables RLS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.admin_global_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid UNIQUE NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000'::uuid,
  default_call_end_time text NOT NULL DEFAULT '23:59',
  default_rules_json jsonb NOT NULL DEFAULT '{
    "overnight_dt_start": "00:00",
    "overnight_dt_end": "07:00",
    "daily_ot_after_hours": 8,
    "daily_dt_after_hours": 12,
    "meal_penalty_after_hours": 5,
    "turnaround_hours": 8,
    "min_call_hours": 4,
    "hour_increment": 1,
    "ot_multiplier": 1.5,
    "dt_multiplier": 2,
    "hdt_multiplier": 2.5,
    "alert_6th_day": true,
    "alert_7th_day": true,
    "consecutive_day_scope": "EMPLOYER"
  }'::jsonb,
  strip_venue_prefixes boolean NOT NULL DEFAULT true,
  known_venue_employer_prefixes text[] NOT NULL DEFAULT '{}'::text[],
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed one default row synced with existing org_settings when present
INSERT INTO public.admin_global_settings (org_id, default_call_end_time, default_rules_json)
SELECT
  COALESCE(o.org_id, '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE(NULLIF(o.default_call_end_time, ''), '23:59'),
  CASE
    WHEN o.default_rules_json IS NOT NULL AND o.default_rules_json <> '{}'::jsonb
      THEN '{
        "overnight_dt_start": "00:00",
        "overnight_dt_end": "07:00",
        "daily_ot_after_hours": 8,
        "daily_dt_after_hours": 12,
        "meal_penalty_after_hours": 5,
        "turnaround_hours": 8,
        "min_call_hours": 4,
        "hour_increment": 1,
        "ot_multiplier": 1.5,
        "dt_multiplier": 2,
        "hdt_multiplier": 2.5,
        "alert_6th_day": true,
        "alert_7th_day": true,
        "consecutive_day_scope": "EMPLOYER"
      }'::jsonb || o.default_rules_json
    ELSE '{
      "overnight_dt_start": "00:00",
      "overnight_dt_end": "07:00",
      "daily_ot_after_hours": 8,
      "daily_dt_after_hours": 12,
      "meal_penalty_after_hours": 5,
      "turnaround_hours": 8,
      "min_call_hours": 4,
      "hour_increment": 1,
      "ot_multiplier": 1.5,
      "dt_multiplier": 2,
      "hdt_multiplier": 2.5,
      "alert_6th_day": true,
      "alert_7th_day": true,
      "consecutive_day_scope": "EMPLOYER"
    }'::jsonb
  END
FROM public.org_settings o
LIMIT 1
ON CONFLICT (org_id) DO NOTHING;

-- Fallback seed if org_settings was empty
INSERT INTO public.admin_global_settings (org_id)
VALUES ('00000000-0000-0000-0000-000000000000'::uuid)
ON CONFLICT (org_id) DO NOTHING;

-- Canonical Skill Alias Dictionary (zero venue/employer prefixes)
CREATE TABLE IF NOT EXISTS public.skill_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alias_text text NOT NULL,
  alias_normalized text NOT NULL UNIQUE,
  canonical_skill_name text NOT NULL,
  position_id integer REFERENCES public.positions(id) ON DELETE SET NULL,
  skill_id integer REFERENCES public.skills(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_skill_aliases_canonical
  ON public.skill_aliases (canonical_skill_name);

-- Seed common clean stagehand abbreviations (no venue/employer prefixes)
INSERT INTO public.skill_aliases (alias_text, alias_normalized, canonical_skill_name)
VALUES
  ('FOH', 'foh', 'Audio A1'),
  ('A1', 'a1', 'Audio A1'),
  ('A2', 'a2', 'Audio A2'),
  ('Aud', 'aud', 'Audio'),
  ('V1', 'v1', 'Video V1'),
  ('V2', 'v2', 'Video V2'),
  ('Vid', 'vid', 'Video'),
  ('L1', 'l1', 'Lighting L1'),
  ('LD', 'ld', 'Lighting Designer'),
  ('Elec', 'elec', 'Electrician'),
  ('Carp', 'carp', 'Carpenter'),
  ('Spot', 'spot', 'Spot Operator'),
  ('Spot Op', 'spot op', 'Spot Operator'),
  ('Fork', 'fork', 'Forklift Operator'),
  ('Forklift', 'forklift', 'Forklift Operator'),
  ('Rig', 'rig', 'Rigger'),
  ('Dept Head', 'dept head', 'Department Head'),
  ('Dept. Heads', 'dept heads', 'Department Head'),
  ('Stagehands', 'stagehands', 'Hand'),
  ('General Labor', 'general labor', 'Hand'),
  ('Loaders', 'loaders', 'Loader'),
  ('Truck Loader', 'truck loader', 'Loader')
ON CONFLICT (alias_normalized) DO NOTHING;

-- Auto-link seeded aliases to matching positions / skills where exact title matches
UPDATE public.skill_aliases sa
SET position_id = p.id
FROM public.positions p
WHERE sa.position_id IS NULL
  AND LOWER(TRIM(p.position_title)) = LOWER(TRIM(sa.canonical_skill_name));

UPDATE public.skill_aliases sa
SET skill_id = s.id
FROM public.skills s
WHERE sa.skill_id IS NULL
  AND LOWER(TRIM(s.skill_name)) = LOWER(TRIM(sa.canonical_skill_name));

-- Expose to Data API & enable RLS
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_global_settings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.skill_aliases TO anon, authenticated;

ALTER TABLE public.admin_global_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skill_aliases ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'admin_global_settings' AND policyname = 'admin_global_settings_all'
  ) THEN
    CREATE POLICY admin_global_settings_all
      ON public.admin_global_settings
      FOR ALL
      TO anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'skill_aliases' AND policyname = 'skill_aliases_all'
  ) THEN
    CREATE POLICY skill_aliases_all
      ON public.skill_aliases
      FOR ALL
      TO anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
