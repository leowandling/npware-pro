-- ============================================================================
-- NPware Pro — Dispatch Lists Metadata:
--   priority_order, sort_mode, badge_color, local_id on public.crew_label_lists
-- ============================================================================

ALTER TABLE public.crew_label_lists
  ADD COLUMN IF NOT EXISTS priority_order integer,
  ADD COLUMN IF NOT EXISTS sort_mode text NOT NULL DEFAULT 'seniority',
  ADD COLUMN IF NOT EXISTS badge_color text NOT NULL DEFAULT '#06b6d4',
  ADD COLUMN IF NOT EXISTS local_id uuid;

UPDATE public.crew_label_lists
  SET priority_order = COALESCE(sort_priority, sort_order, 10)
  WHERE priority_order IS NULL;

CREATE INDEX IF NOT EXISTS idx_crew_label_lists_priority_order
  ON public.crew_label_lists (priority_order);

CREATE INDEX IF NOT EXISTS idx_crew_label_lists_local_id
  ON public.crew_label_lists (local_id);
