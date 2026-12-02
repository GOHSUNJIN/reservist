-- 2026-12-02_10_self_maintaining.sql
-- Makes ReservistGO run without a developer:
--   1. Masters can make other admins Masters; the last Master can never be removed
--   4. Public holidays refill themselves every year
--   5. Photos are cleaned up 30 days after dekit
--   8. Old personal data is cleared automatically; activity log is admin-only
--   3/6. Keep-alive heartbeat and weekly backups (kept 8 weeks)
--   7. Info tab content and HQ location are editable per department
-- Run once in Supabase > SQL Editor. Safe to run again.
-- Undo: 2026-12-02_10b_self_maintaining_rollback.sql
BEGIN;

DO $$ BEGIN
  IF to_regclass('app_private.public_holidays') IS NULL THEN
    RAISE EXCEPTION 'Run 2026-11-20_5_followup.sql first.';
  END IF;
END $$;

-- ===========================================================================
-- 1. Master role
-- ===========================================================================
-- Change an admin to Master or a Master back to admin. Masters only.
CREATE OR REPLACE FUNCTION public.set_admin_role(p_target uuid, p_role text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_old text; v_name text; v_masters int;
BEGIN
  IF NOT app_private.is_master() THEN
    RAISE EXCEPTION 'Only a Master can change admin roles.' USING ERRCODE = '42501';
  END IF;
  IF p_role NOT IN ('admin', 'master') THEN
    RAISE EXCEPTION 'Role must be admin or master.' USING ERRCODE = '22023';
  END IF;
  SELECT x.role::text, x.name INTO v_old, v_name FROM public.personnel x
  WHERE x.id = p_target AND x.is_active FOR UPDATE;
  IF v_old IS NULL OR v_old NOT IN ('admin', 'master') THEN
    RAISE EXCEPTION 'That person is not an active admin.' USING ERRCODE = '22023';
  END IF;
  IF v_old = p_role THEN RETURN p_role; END IF;
  IF p_role = 'admin' THEN
    IF p_target = app_private.me_pid() THEN
      RAISE EXCEPTION 'You cannot remove your own Master role. Ask another Master.' USING ERRCODE = '42501';
    END IF;
    SELECT count(*) INTO v_masters FROM public.personnel x WHERE x.role::text = 'master' AND x.is_active;
    IF v_masters <= 1 THEN
      RAISE EXCEPTION 'There must always be at least one Master.' USING ERRCODE = '42501';
    END IF;
  END IF;
  UPDATE public.personnel SET role = p_role WHERE id = p_target;
  RETURN p_role;
END $$;
REVOKE ALL ON FUNCTION public.set_admin_role(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_admin_role(uuid, text) TO authenticated;

-- Never let any path (app, API or SQL editor) remove or deactivate the last active Master
CREATE OR REPLACE FUNCTION app_private.last_master_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_left int;
BEGIN
  IF OLD.role::text = 'master' AND OLD.is_active
     AND (TG_OP = 'DELETE' OR NEW.role::text <> 'master' OR NOT coalesce(NEW.is_active, false)) THEN
    SELECT count(*) INTO v_left FROM public.personnel x
    WHERE x.role::text = 'master' AND x.is_active AND x.id <> OLD.id;
    IF v_left = 0 THEN
      RAISE EXCEPTION 'This is the last Master. Make another admin a Master first.' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS last_master_guard ON public.personnel;
CREATE TRIGGER last_master_guard BEFORE UPDATE OR DELETE ON public.personnel
  FOR EACH ROW EXECUTE FUNCTION app_private.last_master_guard();
REVOKE ALL ON FUNCTION app_private.last_master_guard() FROM PUBLIC;

-- ===========================================================================
-- 4. Public holidays refill themselves
-- ===========================================================================
-- The nightly auto-absent job already skips app_private.public_holidays, but the
-- list stopped at 2027. Admin browsers now add newly published holidays (from a
-- public holiday feed) once a day, and anyone signed in can read the list.
CREATE OR REPLACE FUNCTION public.list_public_holidays(p_from date, p_to date)
RETURNS TABLE (day date, name text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT h.date, h.name FROM app_private.public_holidays h
  WHERE h.date BETWEEN p_from AND p_to ORDER BY h.date
$$;
REVOKE ALL ON FUNCTION public.list_public_holidays(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_holidays(date, date) TO authenticated;

-- Insert-only: never changes or removes a date already in the list.
-- A holiday on a Sunday also adds the Monday after it, as MOM does.
CREATE OR REPLACE FUNCTION public.add_public_holidays(p_days jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_role text := app_private.me_role(); v_today date := app_private.sg_today();
        e jsonb; v_d date; v_name text; v_n integer := 0; v_c integer;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('admin', 'master') THEN
    RAISE EXCEPTION 'Only supervisors can add holidays.' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_days) <> 'array' OR jsonb_array_length(p_days) > 80 THEN
    RAISE EXCEPTION 'Send a list of up to 80 holidays.' USING ERRCODE = '22023';
  END IF;
  FOR e IN SELECT * FROM jsonb_array_elements(p_days) LOOP
    BEGIN
      v_d := (e ->> 'date')::date;
    EXCEPTION WHEN others THEN CONTINUE;
    END;
    v_name := left(btrim(coalesce(e ->> 'name', '')), 60);
    IF v_d IS NULL OR v_name = '' OR v_d < v_today - 31 OR v_d > v_today + 1100 THEN CONTINUE; END IF;
    INSERT INTO app_private.public_holidays (date, name) VALUES (v_d, v_name) ON CONFLICT (date) DO NOTHING;
    GET DIAGNOSTICS v_c = ROW_COUNT; v_n := v_n + v_c;
    IF EXTRACT(ISODOW FROM v_d) = 7 THEN
      INSERT INTO app_private.public_holidays (date, name) VALUES (v_d + 1, left(v_name || ' (observed)', 60))
      ON CONFLICT (date) DO NOTHING;
      GET DIAGNOSTICS v_c = ROW_COUNT; v_n := v_n + v_c;
    END IF;
  END LOOP;
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION public.add_public_holidays(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_public_holidays(jsonb) TO authenticated;

-- ===========================================================================
-- 5. Photo clean-up
-- ===========================================================================
-- Reservists whose cycle dekitted more than 30 days ago and who are no longer
-- active. Admin browsers delete these photos once a day (storage files can only
-- be deleted through the storage API, not from SQL). Admins only see their own
-- department; Masters see all.
CREATE OR REPLACE FUNCTION public.stale_photo_ids()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id::text FROM public.personnel p
  LEFT JOIN public.batches b ON b.id = p.batch_id
  WHERE coalesce(p.role::text, 'reservist') = 'reservist' AND NOT p.is_active
    AND coalesce(b.dekit_date, (p.deactivated_at AT TIME ZONE 'Asia/Singapore')::date, p.created_at::date)
        < app_private.sg_today() - 30
    AND app_private.can_manage_person(p.id)
  LIMIT 2000
$$;
REVOKE ALL ON FUNCTION public.stale_photo_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.stale_photo_ids() TO authenticated;

-- @@SECTION_8@@

COMMIT;
