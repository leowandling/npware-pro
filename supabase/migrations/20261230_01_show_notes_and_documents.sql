-- ============================================================================
-- NPware Pro — Show Audit Notes & Show Documents Migration
-- Tables:
--   1. public.show_notes (Show-level timestamped audit & public calendar notes)
--   2. public.show_documents (Show-level uploaded documents with calendar toggle)
-- Safe to re-run in Supabase SQL Editor.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.show_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  show_id uuid NOT NULL REFERENCES public.shows(id) ON DELETE CASCADE,
  note_text text NOT NULL,
  is_public_calendar boolean NOT NULL DEFAULT false,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.show_notes
  ADD COLUMN IF NOT EXISTS show_id uuid REFERENCES public.shows(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS note_text text,
  ADD COLUMN IF NOT EXISTS is_public_calendar boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_by_name text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.show_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  show_id uuid NOT NULL REFERENCES public.shows(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  storage_path text NOT NULL,
  display_in_calendar boolean NOT NULL DEFAULT false,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.show_documents
  ADD COLUMN IF NOT EXISTS show_id uuid REFERENCES public.shows(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS file_name text,
  ADD COLUMN IF NOT EXISTS storage_path text,
  ADD COLUMN IF NOT EXISTS display_in_calendar boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_by_name text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- Indexes for rapid lookup on show screens
CREATE INDEX IF NOT EXISTS idx_show_notes_show_id
  ON public.show_notes (show_id);

CREATE INDEX IF NOT EXISTS idx_show_notes_created_at
  ON public.show_notes (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_show_documents_show_id
  ON public.show_documents (show_id);

CREATE INDEX IF NOT EXISTS idx_show_documents_created_at
  ON public.show_documents (created_at DESC);

-- Ensure dispatch-docs storage bucket exists and allows general show documents
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('dispatch-docs', 'dispatch-docs', false, 52428800, NULL)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = NULL;

-- Permissions and Row Level Security
GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.show_notes,
  public.show_documents
TO anon, authenticated;

ALTER TABLE public.show_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "show_notes_all" ON public.show_notes;
CREATE POLICY "show_notes_all"
  ON public.show_notes
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.show_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "show_documents_all" ON public.show_documents;
CREATE POLICY "show_documents_all"
  ON public.show_documents
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Ensure storage policies exist for dispatch-docs
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'dispatch_docs_select'
  ) THEN
    CREATE POLICY dispatch_docs_select
      ON storage.objects FOR SELECT TO anon, authenticated
      USING (bucket_id = 'dispatch-docs');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'dispatch_docs_insert'
  ) THEN
    CREATE POLICY dispatch_docs_insert
      ON storage.objects FOR INSERT TO anon, authenticated
      WITH CHECK (bucket_id = 'dispatch-docs');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'dispatch_docs_update'
  ) THEN
    CREATE POLICY dispatch_docs_update
      ON storage.objects FOR UPDATE TO anon, authenticated
      USING (bucket_id = 'dispatch-docs')
      WITH CHECK (bucket_id = 'dispatch-docs');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'dispatch_docs_delete'
  ) THEN
    CREATE POLICY dispatch_docs_delete
      ON storage.objects FOR DELETE TO anon, authenticated
      USING (bucket_id = 'dispatch-docs');
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
