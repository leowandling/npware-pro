ALTER TABLE public.shows ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) DEFAULT auth.uid();
CREATE INDEX IF NOT EXISTS idx_shows_created_by ON public.shows(created_by);
