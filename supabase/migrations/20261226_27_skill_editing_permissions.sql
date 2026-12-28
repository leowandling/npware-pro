-- ============================================================================
-- NPware Pro — Configurable Employee Skill Editing Permissions & RLS
--   1. Adds org_settings.allow_employee_skill_self_edit (boolean, default false)
--      and org_settings.skill_edit_level (text, default 'admin_only') scoped to
--      org_settings.org_id (local_id).
--   2. Enforces matching role & self-edit rules on public.employee_skills via RLS.
-- ============================================================================

-- 1. Organization settings columns (scoped per local / org_id)
ALTER TABLE public.org_settings
  ADD COLUMN IF NOT EXISTS allow_employee_skill_self_edit boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS skill_edit_level text NOT NULL DEFAULT 'admin_only';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'org_settings_skill_edit_level_check'
      AND conrelid = 'public.org_settings'::regclass
  ) THEN
    ALTER TABLE public.org_settings
      ADD CONSTRAINT org_settings_skill_edit_level_check
      CHECK (
        skill_edit_level IN (
          'admin_only',
          'admin_dispatch',
          'admin_dispatch_steward',
          'all_users'
        )
      );
  END IF;
END $$;

-- 2. Supporting indexes for fast RLS evaluation
CREATE INDEX IF NOT EXISTS idx_crew_members_auth_user_id
  ON public.crew_members (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_employee_skills_employee_id
  ON public.employee_skills (employee_id);

-- 3. Private SECURITY DEFINER helper (not exposed via PostgREST)
CREATE SCHEMA IF NOT EXISTS private;

CREATE OR REPLACE FUNCTION private.can_edit_employee_skills(target_employee_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_caller_id uuid;
  v_caller_role text;
  v_skill_edit_level text := 'admin_only';
  v_allow_self_edit boolean := false;
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  SELECT cm.id, upper(coalesce(btrim(cm.role), 'CREW'))
    INTO v_caller_id, v_caller_role
  FROM public.crew_members cm
  WHERE cm.auth_user_id = v_uid
  LIMIT 1;

  IF v_caller_id IS NULL THEN
    RETURN false;
  END IF;

  -- Admins & Business Agents may always manage skills
  IF v_caller_role IN ('ADMIN', 'BUSINESS_AGENT') THEN
    RETURN true;
  END IF;

  SELECT
    coalesce(os.skill_edit_level, 'admin_only'),
    coalesce(os.allow_employee_skill_self_edit, false)
    INTO v_skill_edit_level, v_allow_self_edit
  FROM public.org_settings os
  ORDER BY os.updated_at DESC NULLS LAST, os.created_at DESC NULLS LAST
  LIMIT 1;

  IF v_skill_edit_level = 'admin_only' THEN
    RETURN (v_allow_self_edit AND target_employee_id = v_caller_id);
  END IF;

  IF v_skill_edit_level = 'admin_dispatch' THEN
    RETURN v_caller_role IN ('DISPATCHER', 'DISPATCH')
      OR (v_allow_self_edit AND target_employee_id = v_caller_id);
  END IF;

  IF v_skill_edit_level = 'admin_dispatch_steward' THEN
    RETURN v_caller_role IN ('DISPATCHER', 'DISPATCH', 'STEWARD')
      OR (v_allow_self_edit AND target_employee_id = v_caller_id);
  END IF;

  IF v_skill_edit_level = 'all_users' THEN
    -- Non-admin staff tiers retain staff access; regular crew may ONLY edit their own skills
    IF v_caller_role IN ('DISPATCHER', 'DISPATCH', 'STEWARD') THEN
      RETURN true;
    END IF;
    RETURN target_employee_id = v_caller_id;
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION private.can_edit_employee_skills(uuid) FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_edit_employee_skills(uuid) TO authenticated;

-- 4. Row-Level Security policies on public.employee_skills
ALTER TABLE public.employee_skills ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "employee_skills_select_all" ON public.employee_skills;
CREATE POLICY "employee_skills_select_all"
  ON public.employee_skills
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "employee_skills_insert_by_policy" ON public.employee_skills;
CREATE POLICY "employee_skills_insert_by_policy"
  ON public.employee_skills
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT private.can_edit_employee_skills(employee_id)));

DROP POLICY IF EXISTS "employee_skills_update_by_policy" ON public.employee_skills;
CREATE POLICY "employee_skills_update_by_policy"
  ON public.employee_skills
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.can_edit_employee_skills(employee_id)))
  WITH CHECK ((SELECT private.can_edit_employee_skills(employee_id)));

DROP POLICY IF EXISTS "employee_skills_delete_by_policy" ON public.employee_skills;
CREATE POLICY "employee_skills_delete_by_policy"
  ON public.employee_skills
  FOR DELETE
  TO authenticated
  USING ((SELECT private.can_edit_employee_skills(employee_id)));

NOTIFY pgrst, 'reload schema';
