-- Add nullable master_contract_id FK on public.shows so every show can store its governing Master CBA directly
-- (even when using a custom/one-off Rate Sheet).

ALTER TABLE public.shows
  ADD COLUMN IF NOT EXISTS master_contract_id uuid
  REFERENCES public.master_contracts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_shows_master_contract_id
  ON public.shows (master_contract_id)
  WHERE master_contract_id IS NOT NULL;
