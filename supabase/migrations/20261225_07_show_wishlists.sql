-- ============================================================================
-- NPware Pro — Idempotent Migration:
--   Add show_wishlists table for Calendar Job Modal Wished / Ignored toggle
-- Safe to re-run in Supabase SQL Editor or via Supabase CLI / MCP.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.show_wishlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  show_id uuid NOT NULL REFERENCES public.shows(id) ON DELETE CASCADE,
  crew_id uuid REFERENCES public.crew_members(id) ON DELETE CASCADE,
  auth_user_id uuid,
  status text NOT NULL CHECK (status IN ('wished', 'ignored')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_show_wishlists_show_crew
  ON public.show_wishlists (show_id, crew_id)
  WHERE crew_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_show_wishlists_show_auth_user
  ON public.show_wishlists (show_id, auth_user_id)
  WHERE auth_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_show_wishlists_show_id
  ON public.show_wishlists (show_id);

CREATE INDEX IF NOT EXISTS idx_show_wishlists_crew_id
  ON public.show_wishlists (crew_id)
  WHERE crew_id IS NOT NULL;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.show_wishlists TO anon, authenticated;

-- NOTE: Tighten TO authenticated + auth.uid() / crew_id checks before production launch.
ALTER TABLE public.show_wishlists ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "show_wishlists_all_access" ON public.show_wishlists;
CREATE POLICY "show_wishlists_all_access"
  ON public.show_wishlists
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

NOTIFY pgrst, 'reload schema';
