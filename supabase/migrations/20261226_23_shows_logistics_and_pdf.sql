-- Add nullable site logistics, on-site contact, PPE/gear, internal dispatch notes,
-- and idempotent PDF metadata columns to public.shows for the Show Binder Modal.

ALTER TABLE public.shows
  ADD COLUMN IF NOT EXISTS pdf_storage_path text,
  ADD COLUMN IF NOT EXISTS pdf_file_name text,
  ADD COLUMN IF NOT EXISTS onsite_contact_name text,
  ADD COLUMN IF NOT EXISTS onsite_contact_phone text,
  ADD COLUMN IF NOT EXISTS site_logistics_notes text,
  ADD COLUMN IF NOT EXISTS ppe_gear_notes text,
  ADD COLUMN IF NOT EXISTS dispatch_notes text;
