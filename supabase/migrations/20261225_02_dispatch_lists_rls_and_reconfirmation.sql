-- ============================================================================
-- NPware Pro — Complete Idempotent Migration:
--   1. crew_label_lists (id, name, sort_order, sort_priority, active, created_at)
--      & crew_label_members (id, list_id, employee_id, created_at) + RLS
--   2. RLS policies & grants on employer_venues, crew_infractions, contacts
--      (plus employer_contacts, venue_contacts, show_contacts, dispatch_notifications)
--   3. call_assignments.needs_reconfirmation boolean default false (+ reconfirmation_sent_at)
-- Safe to re-run in Supabase SQL Editor or via Supabase CLI / MCP.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. crew_label_lists & crew_label_members (Special Float Lists)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crew_label_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 1,
  sort_priority integer NOT NULL DEFAULT 1,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.crew_label_lists
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS sort_priority integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_crew_label_lists_name_lower
  ON public.crew_label_lists (lower(name));

CREATE TABLE IF NOT EXISTS public.crew_label_members (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  list_id uuid NOT NULL REFERENCES public.crew_label_lists(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.crew_members(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (list_id, employee_id)
);

ALTER TABLE public.crew_label_members
  ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_crew_label_members_id
  ON public.crew_label_members (id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_crew_label_members_list_employee
  ON public.crew_label_members (list_id, employee_id);

CREATE INDEX IF NOT EXISTS idx_crew_label_members_employee_id
  ON public.crew_label_members (employee_id);

-- ----------------------------------------------------------------------------
-- 2. call_assignments.needs_reconfirmation (alongside existing response_code)
-- ----------------------------------------------------------------------------
ALTER TABLE public.call_assignments
  ADD COLUMN IF NOT EXISTS needs_reconfirmation boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reconfirmation_sent_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_call_assignments_needs_reconfirmation
  ON public.call_assignments (call_id)
  WHERE needs_reconfirmation = true;

-- ----------------------------------------------------------------------------
-- 3. Grants & RLS Policies on crew_label_lists, crew_label_members,
--    employer_venues, crew_infractions, contacts (+ contact link tables),
--    and dispatch_notifications
--    NOTE: Tighten TO authenticated + role checks before production launch.
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.crew_label_lists,
  public.crew_label_members,
  public.employer_venues,
  public.crew_infractions,
  public.contacts,
  public.employer_contacts,
  public.venue_contacts,
  public.show_contacts,
  public.dispatch_notifications
TO anon, authenticated;

-- crew_label_lists
ALTER TABLE public.crew_label_lists ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "crew_label_lists_all_access" ON public.crew_label_lists;
CREATE POLICY "crew_label_lists_all_access"
  ON public.crew_label_lists
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- crew_label_members
ALTER TABLE public.crew_label_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "crew_label_members_all_access" ON public.crew_label_members;
CREATE POLICY "crew_label_members_all_access"
  ON public.crew_label_members
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- employer_venues
ALTER TABLE public.employer_venues ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "employer_venues_all_access" ON public.employer_venues;
CREATE POLICY "employer_venues_all_access"
  ON public.employer_venues
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- crew_infractions
ALTER TABLE public.crew_infractions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "crew_infractions_all_access" ON public.crew_infractions;
CREATE POLICY "crew_infractions_all_access"
  ON public.crew_infractions
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- contacts
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "contacts_all_access" ON public.contacts;
CREATE POLICY "contacts_all_access"
  ON public.contacts
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- employer_contacts
ALTER TABLE public.employer_contacts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "employer_contacts_all_access" ON public.employer_contacts;
CREATE POLICY "employer_contacts_all_access"
  ON public.employer_contacts
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- venue_contacts
ALTER TABLE public.venue_contacts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "venue_contacts_all_access" ON public.venue_contacts;
CREATE POLICY "venue_contacts_all_access"
  ON public.venue_contacts
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- show_contacts
ALTER TABLE public.show_contacts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "show_contacts_all_access" ON public.show_contacts;
CREATE POLICY "show_contacts_all_access"
  ON public.show_contacts
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- dispatch_notifications
ALTER TABLE public.dispatch_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "dispatch_notifications_all_access" ON public.dispatch_notifications;
CREATE POLICY "dispatch_notifications_all_access"
  ON public.dispatch_notifications
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
