-- ============================================================================
-- NPware Pro — Master CBA PDF Storage Columns & Supabase Storage Bucket
--   1. Adds nullable `pdf_storage_path` and `pdf_file_name` columns to `public.master_contracts`
--   2. Creates private `contract-pdfs` Supabase Storage bucket (50 MB, application/pdf)
--   3. Adds authenticated RLS policies on `storage.objects` (SELECT, INSERT, UPDATE, DELETE)
-- Idempotent migration (safe to re-run in Supabase SQL Editor or via MCP)
-- ============================================================================

ALTER TABLE public.master_contracts
  ADD COLUMN IF NOT EXISTS pdf_storage_path text,
  ADD COLUMN IF NOT EXISTS pdf_file_name text;

COMMENT ON COLUMN public.master_contracts.pdf_storage_path IS
  'Supabase Storage object path inside the contract-pdfs bucket for the original uploaded CBA PDF.';

COMMENT ON COLUMN public.master_contracts.pdf_file_name IS
  'Original filename of the uploaded CBA PDF for display and download.';

-- Create private storage bucket for Master CBA PDFs
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'contract-pdfs',
  'contract-pdfs',
  false,
  52428800,
  ARRAY['application/pdf']::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Authenticated RLS policies on storage.objects scoped to contract-pdfs
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'contract_pdfs_authenticated_select'
  ) THEN
    CREATE POLICY contract_pdfs_authenticated_select
      ON storage.objects
      FOR SELECT
      TO authenticated
      USING (bucket_id = 'contract-pdfs');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'contract_pdfs_authenticated_insert'
  ) THEN
    CREATE POLICY contract_pdfs_authenticated_insert
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (bucket_id = 'contract-pdfs');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'contract_pdfs_authenticated_update'
  ) THEN
    CREATE POLICY contract_pdfs_authenticated_update
      ON storage.objects
      FOR UPDATE
      TO authenticated
      USING (bucket_id = 'contract-pdfs')
      WITH CHECK (bucket_id = 'contract-pdfs');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'contract_pdfs_authenticated_delete'
  ) THEN
    CREATE POLICY contract_pdfs_authenticated_delete
      ON storage.objects
      FOR DELETE
      TO authenticated
      USING (bucket_id = 'contract-pdfs');
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
