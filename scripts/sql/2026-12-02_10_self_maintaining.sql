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

-- @@SECTION_4@@

COMMIT;
