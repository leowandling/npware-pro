-- Add four-tier Ask CBA crew access toggle to org_settings
-- Values: 'scoped' (default: Admin / Committee / Dispatcher setting / Assigned Steward) or 'all' (Crew may also use Ask CBA)
ALTER TABLE public.org_settings
  ADD COLUMN IF NOT EXISTS ask_cba_access text NOT NULL DEFAULT 'scoped';
