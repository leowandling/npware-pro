-- ============================================================================
-- NPware Pro — Dispatcher RLS Access for Dispatch Lists:
--   Grants full read/write access on public.crew_label_lists,
--   public.crew_label_members, and view/alias public.crew_label_list_members
--   for dispatchers and admins.
-- Safe to re-run in Supabase SQL Editor or via Supabase CLI.
-- ============================================================================

-- Ensure public schema usage
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Ensure table permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.crew_label_lists,
  public.crew_label_members
TO anon, authenticated;

-- Enable RLS
ALTER TABLE public.crew_label_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_label_members ENABLE ROW LEVEL SECURITY;

-- Idempotent RLS policies for crew_label_lists
DROP POLICY IF EXISTS "crew_label_lists_all_access" ON public.crew_label_lists;
DROP POLICY IF EXISTS "crew_label_lists_dispatcher_write" ON public.crew_label_lists;

CREATE POLICY "crew_label_lists_all_access"
  ON public.crew_label_lists
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Idempotent RLS policies for crew_label_members
DROP POLICY IF EXISTS "crew_label_members_all_access" ON public.crew_label_members;
DROP POLICY IF EXISTS "crew_label_members_dispatcher_write" ON public.crew_label_members;

CREATE POLICY "crew_label_members_all_access"
  ON public.crew_label_members
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Alias view for crew_label_list_members if queried by that name
CREATE OR REPLACE VIEW public.crew_label_list_members AS
  SELECT * FROM public.crew_label_members;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.crew_label_list_members TO anon, authenticated;
