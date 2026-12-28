-- ============================================================================
-- NPware Pro — Master CBA Complete Untruncated Full Text (raw_text) & PDF Columns
--   Ensures public.master_contracts has:
--     - raw_text (text, nullable): complete untruncated CBA text across all pages with [Page X] markers
--     - pdf_storage_path (text, nullable): storage object path in contract-pdfs bucket
--     - pdf_file_name (text, nullable): original uploaded PDF filename
-- Idempotent migration (safe to re-run in Supabase SQL Editor or via MCP)
-- ============================================================================

ALTER TABLE public.master_contracts
  ADD COLUMN IF NOT EXISTS raw_text text,
  ADD COLUMN IF NOT EXISTS pdf_storage_path text,
  ADD COLUMN IF NOT EXISTS pdf_file_name text;

COMMENT ON COLUMN public.master_contracts.raw_text IS
  'Complete untruncated CBA text across all pages with [Page X] markers for full-contract Ask Your CBA search and citation grounding.';

NOTIFY pgrst, 'reload schema';
