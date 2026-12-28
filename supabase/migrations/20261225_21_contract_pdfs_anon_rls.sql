-- ============================================================================
-- NPware Pro — Align `contract-pdfs` Storage RLS Policies with `master_contracts`
--   Allows server route (/api/contracts/[id]/pdf) and local admin flows to upload,
--   replace, and generate signed URLs for CBA PDFs in `contract-pdfs` even when
--   SUPABASE_SERVICE_ROLE_KEY is not set in local .env.local (anon key fallback).
-- Idempotent migration (safe to re-run in Supabase SQL Editor or via MCP)
-- ============================================================================

ALTER POLICY contract_pdfs_authenticated_select
  ON storage.objects
  TO anon, authenticated;

ALTER POLICY contract_pdfs_authenticated_insert
  ON storage.objects
  TO anon, authenticated;

ALTER POLICY contract_pdfs_authenticated_update
  ON storage.objects
  TO anon, authenticated;

ALTER POLICY contract_pdfs_authenticated_delete
  ON storage.objects
  TO anon, authenticated;
