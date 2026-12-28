-- ============================================================================
-- NPware Pro — Layer 2 Rate Sheets PDF Storage & Viewing Standardization
--   1. Ensures `public.contracts` has nullable `pdf_storage_path` and
--      `pdf_file_name` columns (idempotent ADD COLUMN IF NOT EXISTS).
--   2. Ensures the private `ratesheet-pdfs` Supabase Storage bucket exists
--      (50 MB limit, application/pdf only).
--   3. Ensures idempotent storage.objects RLS policies for `ratesheet-pdfs`.
-- Safe to re-run in Supabase SQL Editor or via Supabase MCP.
-- ============================================================================

ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS pdf_storage_path text,
  ADD COLUMN IF NOT EXISTS pdf_file_name text;

COMMENT ON COLUMN public.contracts.pdf_storage_path IS
  'Supabase Storage object path inside the ratesheet-pdfs bucket for the attached Rate Sheet PDF.';
COMMENT ON COLUMN public.contracts.pdf_file_name IS
  'Original filename of the attached Rate Sheet PDF.';

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('ratesheet-pdfs', 'ratesheet-pdfs', false, 52428800, ARRAY['application/pdf']::text[])
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
BEGIN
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
END $$;

NOTIFY pgrst, 'reload schema';
