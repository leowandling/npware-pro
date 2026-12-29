-- 1. Cascade active skill updates -> positions, skill_aliases, and ONLY open/future labor_calls
CREATE OR REPLACE FUNCTION public.fn_sync_skill_updates()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.skill_name IS DISTINCT FROM OLD.skill_name
     OR NEW.level_number IS DISTINCT FROM OLD.level_number
     OR NEW.active IS DISTINCT FROM OLD.active THEN
    UPDATE public.positions
       SET position_title = NEW.skill_name,
           level_number   = COALESCE(NEW.level_number, level_number),
           default_level  = COALESCE(NEW.level_number, default_level),
           is_active      = COALESCE(NEW.active, is_active)
     WHERE skill_id = NEW.id;
    IF NEW.skill_name IS DISTINCT FROM OLD.skill_name AND NEW.active IS NOT FALSE THEN
      UPDATE public.skill_aliases SET canonical_skill_name = NEW.skill_name
       WHERE skill_id = NEW.id OR LOWER(TRIM(canonical_skill_name)) = LOWER(TRIM(OLD.skill_name));
      UPDATE public.labor_calls SET position_title_snapshot = NEW.skill_name
       WHERE required_skill_id = NEW.id AND call_start >= NOW() AND cancelled_at IS NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_sync_skill_updates ON public.skills;
CREATE TRIGGER trg_sync_skill_updates AFTER UPDATE OF skill_name, level_number, active ON public.skills
FOR EACH ROW EXECUTE FUNCTION public.fn_sync_skill_updates();

-- 2. Soft-retire positions & skills used on historical jobs while preserving all payroll/shift records intact
CREATE OR REPLACE FUNCTION public.fn_retire_or_delete_position()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_in_use BOOLEAN := FALSE;
  v_retired TEXT := CASE WHEN OLD.position_title ~* '^Retired\b' THEN OLD.position_title ELSE 'Retired - ' || OLD.position_title END;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.labor_calls WHERE position_id = OLD.id) INTO v_in_use;
  IF NOT v_in_use THEN
    DELETE FROM public.skill_aliases WHERE position_id = OLD.id;
    RETURN OLD;
  END IF;
  DELETE FROM public.skill_aliases WHERE position_id = OLD.id OR (OLD.skill_id IS NOT NULL AND skill_id = OLD.skill_id);
  UPDATE public.labor_calls
     SET archived_position_title = COALESCE(NULLIF(TRIM(archived_position_title), ''), OLD.position_title)
   WHERE position_id = OLD.id;
  UPDATE public.positions SET position_title = v_retired, is_active = FALSE WHERE id = OLD.id;
  IF OLD.skill_id IS NOT NULL THEN
    UPDATE public.skills SET skill_name = v_retired, active = FALSE WHERE id = OLD.skill_id;
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_retire_or_delete_position ON public.positions;
CREATE TRIGGER trg_retire_or_delete_position BEFORE DELETE ON public.positions
FOR EACH ROW EXECUTE FUNCTION public.fn_retire_or_delete_position();

CREATE OR REPLACE FUNCTION public.fn_guard_delete_skill()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_in_use BOOLEAN := FALSE;
  v_retired TEXT := CASE WHEN OLD.skill_name ~* '^Retired\b' THEN OLD.skill_name ELSE 'Retired - ' || OLD.skill_name END;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.labor_calls WHERE required_skill_id = OLD.id OR position_id IN (SELECT id FROM public.positions WHERE skill_id = OLD.id)) INTO v_in_use;
  IF NOT v_in_use THEN RETURN OLD; END IF;
  DELETE FROM public.skill_aliases WHERE skill_id = OLD.id;
  UPDATE public.skills SET skill_name = v_retired, active = FALSE WHERE id = OLD.id;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_delete_skill ON public.skills;
CREATE TRIGGER trg_guard_delete_skill BEFORE DELETE ON public.skills
FOR EACH ROW EXECUTE FUNCTION public.fn_guard_delete_skill();
