-- ============================================================================
-- NPware Pro — Prevent Duplicate Master CBAs by (local_id, normalized title)
--   1. Re-links any child rate sheets from duplicate master_contracts rows to
--      the most recently updated surviving row, then deletes duplicate rows.
--   2. Creates a unique functional index on
--      (COALESCE(local_id::text, 'global'), LOWER(BTRIM(title))).
-- Idempotent migration (safe to re-run in Supabase SQL Editor or via MCP)
-- ============================================================================

WITH ranked AS (
  SELECT
    id,
    FIRST_VALUE(id) OVER (
      PARTITION BY COALESCE(local_id::text, 'global'), LOWER(BTRIM(title))
      ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
    ) AS keeper_id,
    ROW_NUMBER() OVER (
      PARTITION BY COALESCE(local_id::text, 'global'), LOWER(BTRIM(title))
      ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
    ) AS rn
  FROM public.master_contracts
),
dupes AS (
  SELECT id AS dup_id, keeper_id
  FROM ranked
  WHERE rn > 1
),
relinked AS (
  UPDATE public.contracts c
  SET parent_contract_id = d.keeper_id
  FROM dupes d
  WHERE c.parent_contract_id = d.dup_id
  RETURNING c.id
)
DELETE FROM public.master_contracts mc
USING dupes d
WHERE mc.id = d.dup_id;

CREATE UNIQUE INDEX IF NOT EXISTS uq_master_contracts_local_title
  ON public.master_contracts (COALESCE(local_id::text, 'global'), LOWER(BTRIM(title)));

NOTIFY pgrst, 'reload schema';
