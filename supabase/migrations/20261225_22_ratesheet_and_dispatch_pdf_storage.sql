-- ============================================================================
-- NPware Pro — Standardized PDF Storage for Rate Sheets & Dispatch / Shows
--   1. Adds nullable `pdf_storage_path` and `pdf_file_name` columns to:
--      - `public.contracts` (Rate Sheets)
--      - `public.shows` (Dispatch / Shows)
--   2. Creates private Supabase Storage buckets:
--      - `ratesheet-pdfs` (50 MB, application/pdf)
--      - `dispatch-docs` (50 MB, application/pdf)
--   3. Adds idempotent RLS policies on `storage.objects` (SELECT, INSERT, UPDATE, DELETE)
-- Idempotent migration (safe to re-run in Supabase SQL Editor or via MCP)
-- ============================================================================

ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS pdf_storage_path text,
  ADD COLUMN IF NOT EXISTS pdf_file_name text;

ALTER TABLE public.shows
  ADD COLUMN IF NOT EXISTS pdf_storage_path text,
  ADD COLUMN IF NOT EXISTS pdf_file_name text;

COMMENT ON COLUMN public.contracts.pdf_storage_path IS
  'Supabase Storage object path inside the ratesheet-pdfs bucket for the original uploaded Rate Sheet PDF.';
COMMENT ON COLUMN public.contracts.pdf_file_name IS
  'Original filename of the uploaded Rate Sheet PDF.';
COMMENT ON COLUMN public.shows.pdf_storage_path IS
  'Supabase Storage object path inside the dispatch-docs bucket for the uploaded call sheet / show PDF.';
COMMENT ON COLUMN public.shows.pdf_file_name IS
  'Original filename of the uploaded call sheet / show PDF.';

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('ratesheet-pdfs', 'ratesheet-pdfs', false, 52428800, ARRAY['application/pdf']::text[]),
  ('dispatch-docs', 'dispatch-docs', false, 52428800, ARRAY['application/pdf']::text[])
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
BEGIN
  -- ratesheet-pdfs bucket policies
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'ratesheet_pdfs_select'
  ) THEN
    CREATE POLICY ratesheet_pdfs_select
      ON storage.objects FOR SELECT TO anon, authenticated
      USING (bucket_id = 'ratesheet-pdfs');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'ratesheet_pdfs_insert'
  ) THEN
    CREATE POLICY ratesheet_pdfs_insert
      ON storage.objects FOR INSERT TO anon, authenticated
      WITH CHECK (bucket_id = 'ratesheet-pdfs');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'ratesheet_pdfs_update'
  ) THEN
    CREATE POLICY ratesheet_pdfs_update
      ON storage.objects FOR UPDATE TO anon, authenticated
      USING (bucket_id = 'ratesheet-pdfs')
      WITH CHECK (bucket_id = 'ratesheet-pdfs');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'ratesheet_pdfs_delete'
  ) THEN
    CREATE POLICY ratesheet_pdfs_delete
      ON storage.objects FOR DELETE TO anon, authenticated
      USING (bucket_id = 'ratesheet-pdfs');
  END IF;

  -- dispatch-docs bucket policies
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
