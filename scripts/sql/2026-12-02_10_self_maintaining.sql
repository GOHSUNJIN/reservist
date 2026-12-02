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

-- ===========================================================================
-- 8. Personal data clean-up (runs monthly)
-- ===========================================================================
-- 12 months after a reservist's cycle ends (and they are no longer active):
--   name and contact are replaced, notes and note text cleared, login deleted.
--   Attendance rows stay (dates, times, status) so cycle history still adds up.
-- Also: decided sign-up requests older than 12 months are deleted, and activity
-- log entries older than 24 months are deleted.
-- Admin and Master accounts are never touched.
ALTER TABLE public.personnel ADD COLUMN IF NOT EXISTS anonymised_at timestamptz;

CREATE OR REPLACE FUNCTION app_private.apply_retention(p_months int DEFAULT 12)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_cut date := app_private.sg_today() - make_interval(months => greatest(p_months, 6));
        v_ids uuid[]; v_auth uuid[]; v_people int; v_signups int; v_audit int;
BEGIN
  SELECT coalesce(array_agg(p.id), '{}'), coalesce(array_agg(p.auth_id) FILTER (WHERE p.auth_id IS NOT NULL), '{}')
    INTO v_ids, v_auth
  FROM public.personnel p
  LEFT JOIN public.batches b ON b.id = p.batch_id
  WHERE coalesce(p.role::text, 'reservist') = 'reservist' AND NOT p.is_active AND p.anonymised_at IS NULL
    AND coalesce(b.dekit_date, (p.deactivated_at AT TIME ZONE 'Asia/Singapore')::date, p.created_at::date) < v_cut
    -- skip anyone who has a newer active record (a returning reservist)
    AND NOT EXISTS (SELECT 1 FROM public.personnel q WHERE q.auth_id = p.auth_id AND q.id <> p.id AND q.is_active);
  v_people := coalesce(array_length(v_ids, 1), 0);

  IF v_people > 0 THEN
    UPDATE public.personnel SET name = 'Former PNSman', contact = 'removed-' || left(id::text, 8),
      notes = NULL, anonymised_at = now()
    WHERE id = ANY (v_ids);
    UPDATE public.attendance SET welfare_note = NULL, edit_log = '[]'::jsonb, offline_log = '[]'::jsonb
    WHERE personnel_id = ANY (v_ids);
    UPDATE public.leave_requests SET reason = NULL, rejection_reason = NULL
    WHERE personnel_id = ANY (v_ids);
    UPDATE public.audit_log SET target_name = 'Former PNSman' WHERE target_id = ANY (SELECT unnest(v_ids)::text);
    UPDATE public.audit_log SET actor_name = 'Former PNSman' WHERE actor_id = ANY (v_ids);
    UPDATE public.signup_requests SET name = 'Former PNSman', contact = 'removed'
    WHERE auth_id = ANY (v_auth);
    DELETE FROM auth.users WHERE id = ANY (v_auth);
  END IF;

  DELETE FROM public.signup_requests
  WHERE status::text <> 'pending' AND created_at < (v_cut::timestamp AT TIME ZONE 'Asia/Singapore');
  GET DIAGNOSTICS v_signups = ROW_COUNT;
  DELETE FROM public.audit_log WHERE created_at < now() - interval '24 months';
  GET DIAGNOSTICS v_audit = ROW_COUNT;

  RETURN jsonb_build_object('people_cleared', v_people, 'signups_deleted', v_signups, 'log_rows_deleted', v_audit);
END $$;
REVOKE ALL ON FUNCTION app_private.apply_retention(int) FROM PUBLIC;

DO $$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.schedule('monthly-data-cleanup', '30 18 1 * *', 'SELECT app_private.apply_retention();');
  ELSE
    RAISE NOTICE 'pg_cron not installed: monthly clean-up not scheduled.';
  END IF;
END $$;

-- ===========================================================================
-- 3 and 6. Keep-alive and weekly backups (free plan)
-- ===========================================================================
-- The free plan pauses a project after about 7 days with no database activity.
-- A daily Vercel cron job (api/keepalive.js) calls public.heartbeat(), which
-- writes one row. The same call takes a backup if the last one is a week old,
-- so backups keep happening even if pg_cron is not running.
CREATE TABLE IF NOT EXISTS app_private.heartbeat (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_ping timestamptz NOT NULL DEFAULT now(),
  pings bigint NOT NULL DEFAULT 0
);
INSERT INTO app_private.heartbeat (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
REVOKE ALL ON app_private.heartbeat FROM PUBLIC;

-- Snapshots of the app tables (not the activity log). The newest 8 are kept.
CREATE TABLE IF NOT EXISTS app_private.backups (
  id bigserial PRIMARY KEY,
  taken_at timestamptz NOT NULL DEFAULT now(),
  row_count int NOT NULL,
  data jsonb NOT NULL
);
REVOKE ALL ON app_private.backups FROM PUBLIC;

CREATE OR REPLACE FUNCTION app_private.take_backup()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_data jsonb; v_rows int; v_id bigint;
BEGIN
  SELECT jsonb_build_object(
    'personnel',       (SELECT coalesce(jsonb_agg(t), '[]') FROM public.personnel t),
    'batches',         (SELECT coalesce(jsonb_agg(t), '[]') FROM public.batches t),
    'attendance',      (SELECT coalesce(jsonb_agg(t), '[]') FROM public.attendance t),
    'leave_requests',  (SELECT coalesce(jsonb_agg(t), '[]') FROM public.leave_requests t),
    'signup_requests', (SELECT coalesce(jsonb_agg(t), '[]') FROM public.signup_requests t),
    'no_report_days',  (SELECT coalesce(jsonb_agg(t), '[]') FROM public.no_report_days t),
    'public_holidays', (SELECT coalesce(jsonb_agg(t), '[]') FROM app_private.public_holidays t)
  ) INTO v_data;
  SELECT sum(jsonb_array_length(v)) INTO v_rows FROM jsonb_each(v_data) e(k, v);
  INSERT INTO app_private.backups (row_count, data) VALUES (coalesce(v_rows, 0), v_data) RETURNING id INTO v_id;
  DELETE FROM app_private.backups WHERE id NOT IN (SELECT b.id FROM app_private.backups b ORDER BY b.taken_at DESC LIMIT 8);
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION app_private.take_backup() FROM PUBLIC;

-- Called by the daily cron job. Safe for anyone to call: it records the ping,
-- takes a backup only if the last one is 7 days old, and returns nothing private.
CREATE OR REPLACE FUNCTION public.heartbeat()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_last timestamptz;
BEGIN
  UPDATE app_private.heartbeat SET last_ping = now(), pings = pings + 1 WHERE id = 1;
  SELECT max(taken_at) INTO v_last FROM app_private.backups;
  IF v_last IS NULL OR v_last < now() - interval '7 days' THEN
    PERFORM app_private.take_backup();
  END IF;
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.heartbeat() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.heartbeat() TO anon, authenticated;

-- Weekly backup by pg_cron as well (Sunday 03:00 SGT)
DO $$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.schedule('weekly-backup', '0 19 * * 6', 'SELECT app_private.take_backup();');
  END IF;
END $$;

-- Health card for admins: when the app last pinged, last backup, holidays known until
CREATE OR REPLACE FUNCTION public.system_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_role text := app_private.me_role();
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('admin', 'master') THEN
    RAISE EXCEPTION 'Supervisors only.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'last_ping',      (SELECT h.last_ping FROM app_private.heartbeat h WHERE h.id = 1),
    'last_backup',    (SELECT max(b.taken_at) FROM app_private.backups b),
    'backups',        (SELECT count(*) FROM app_private.backups),
    'holidays_until', (SELECT max(h.date) FROM app_private.public_holidays h),
    'masters',        (SELECT count(*) FROM public.personnel x WHERE x.role::text = 'master' AND x.is_active),
    'jobs',           CASE WHEN to_regclass('cron.job') IS NULL THEN NULL
                           ELSE (SELECT coalesce(jsonb_agg(j.jobname ORDER BY j.jobname), '[]') FROM cron.job j) END
  );
END $$;
REVOKE ALL ON FUNCTION public.system_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.system_status() TO authenticated;

-- Masters can download the newest backup from the app (People > Team)
CREATE OR REPLACE FUNCTION public.latest_backup()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT app_private.is_master() THEN
    RAISE EXCEPTION 'Only a Master can download backups.' USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT jsonb_build_object('taken_at', b.taken_at, 'row_count', b.row_count, 'data', b.data)
          FROM app_private.backups b ORDER BY b.taken_at DESC LIMIT 1);
END $$;
REVOKE ALL ON FUNCTION public.latest_backup() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.latest_backup() TO authenticated;

-- First backup now
SELECT app_private.take_backup();

-- ===========================================================================
-- 7. Info tab content and HQ location, editable per department
-- ===========================================================================
-- Admins edit their own department (People > Team > Info & Location);
-- Masters edit any. Blank fields fall back to the app's built-in text.
CREATE TABLE IF NOT EXISTS public.department_settings (
  department     public.department_type PRIMARY KEY,
  hq_name        text,
  hq_lat         double precision,
  hq_lon         double precision,
  hq_range_m     int,
  report_location text,
  report_days    text,
  shift_window   text,
  attire         text,
  transport      text,
  group_chat_link text,
  role_title     text,
  duties         jsonb NOT NULL DEFAULT '[]'::jsonb,
  dekit_steps    jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at     timestamptz,
  updated_by     text
);
ALTER TABLE public.department_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS department_settings_read ON public.department_settings;
CREATE POLICY department_settings_read ON public.department_settings FOR SELECT TO authenticated USING (true);
REVOKE INSERT, UPDATE, DELETE ON public.department_settings FROM anon, authenticated;
GRANT SELECT ON public.department_settings TO authenticated;

-- Today's built-in text, so nothing changes until an admin edits it
INSERT INTO public.department_settings (department, hq_name, hq_lat, hq_lon, hq_range_m, report_location, report_days, shift_window, attire, role_title, duties, dekit_steps)
VALUES
  ('ops_security', 'Bedok DHQ', 1.332572, 103.937189, 250, 'Bedok DHQ Canteen', 'Monday to Friday', NULL, 'Civilian', 'Ops Security',
   '["Escort contractors when required.","Check signages at designated spots.","Assist with Red Teaming exercises if needed."]',
   '["Confirm your meal allowance entitlement count with the Manpower Officer.","Bring hardcopies of any MCs taken.","Update the Manpower Officer in charge once all PNSmen have arrived."]'),
  ('cas', 'Bedok DHQ', 1.332572, 103.937189, 250, 'Bedok DHQ Canteen', 'Monday to Friday', NULL, 'Civilian', 'Crime Prevention',
   '["Escort contractors when required.","Check signages at designated spots.","Assist with Red Teaming exercises if needed."]',
   '["Confirm your meal allowance entitlement count with the Manpower Officer.","Bring hardcopies of any MCs taken.","Update the Manpower Officer in charge once all PNSmen have arrived."]'),
  ('lnf', 'Bedok DHQ', 1.332572, 103.937189, 250, 'Bedok DHQ Canteen', 'Monday to Saturday', '0900 to 1700, Mon to Sat', 'Civilian', 'Logistics and Finance',
   '["Escort contractors to and from the office.","During events, assist with deployments, refreshments and milk runs.","Assist NSFs with moving items from place to place when needed.","Collect and return keys in the L&F office."]',
   '["Confirm your meal allowance entitlement count with the Manpower Officer.","Bring hardcopies of any MCs taken.","Update the Manpower Officer in charge once all PNSmen have arrived."]')
ON CONFLICT (department) DO NOTHING;

CREATE OR REPLACE FUNCTION public.save_department_settings(p_dept text, p jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_lat double precision; v_lon double precision; v_range int; v_link text;
BEGIN
  IF NOT app_private.is_valid_dept(p_dept) OR NOT app_private.can_manage_dept(p_dept) THEN
    RAISE EXCEPTION 'You can only edit your own department.' USING ERRCODE = '42501';
  END IF;
  v_lat := nullif(p ->> 'hq_lat', '')::double precision;
  v_lon := nullif(p ->> 'hq_lon', '')::double precision;
  v_range := nullif(p ->> 'hq_range_m', '')::int;
  v_link := nullif(btrim(coalesce(p ->> 'group_chat_link', '')), '');
  IF v_lat IS NOT NULL AND (v_lat < 1.15 OR v_lat > 1.48) THEN RAISE EXCEPTION 'Latitude must be in Singapore (1.15 to 1.48).' USING ERRCODE = '22023'; END IF;
  IF v_lon IS NOT NULL AND (v_lon < 103.6 OR v_lon > 104.1) THEN RAISE EXCEPTION 'Longitude must be in Singapore (103.6 to 104.1).' USING ERRCODE = '22023'; END IF;
  IF v_range IS NOT NULL AND (v_range < 50 OR v_range > 2000) THEN RAISE EXCEPTION 'Check-in range must be 50 to 2000 m.' USING ERRCODE = '22023'; END IF;
  IF v_link IS NOT NULL AND v_link !~ '^https://(chat\.whatsapp\.com|wa\.me|api\.whatsapp\.com|t\.me)/' THEN
    RAISE EXCEPTION 'Group chat link must be a WhatsApp or Telegram link starting with https://.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(coalesce(p -> 'duties', '[]')) <> 'array' OR jsonb_typeof(coalesce(p -> 'dekit_steps', '[]')) <> 'array'
     OR jsonb_array_length(coalesce(p -> 'duties', '[]')) > 12 OR jsonb_array_length(coalesce(p -> 'dekit_steps', '[]')) > 12 THEN
    RAISE EXCEPTION 'Duties and dekit steps: up to 12 lines each.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.department_settings AS d (department) VALUES (p_dept::public.department_type) ON CONFLICT (department) DO NOTHING;
  UPDATE public.department_settings SET
    hq_name         = left(nullif(btrim(coalesce(p ->> 'hq_name', '')), ''), 60),
    hq_lat          = v_lat,
    hq_lon          = v_lon,
    hq_range_m      = v_range,
    report_location = left(nullif(btrim(coalesce(p ->> 'report_location', '')), ''), 120),
    report_days     = left(nullif(btrim(coalesce(p ->> 'report_days', '')), ''), 80),
    shift_window    = left(nullif(btrim(coalesce(p ->> 'shift_window', '')), ''), 120),
    attire          = left(nullif(btrim(coalesce(p ->> 'attire', '')), ''), 80),
    transport       = left(nullif(btrim(coalesce(p ->> 'transport', '')), ''), 200),
    group_chat_link = left(v_link, 300),
    role_title      = left(nullif(btrim(coalesce(p ->> 'role_title', '')), ''), 60),
    duties          = (SELECT coalesce(jsonb_agg(left(btrim(x), 200)), '[]') FROM jsonb_array_elements_text(coalesce(p -> 'duties', '[]')) x WHERE btrim(x) <> ''),
    dekit_steps     = (SELECT coalesce(jsonb_agg(left(btrim(x), 200)), '[]') FROM jsonb_array_elements_text(coalesce(p -> 'dekit_steps', '[]')) x WHERE btrim(x) <> ''),
    updated_at      = now(),
    updated_by      = (SELECT x.name FROM public.personnel x WHERE x.id = app_private.me_pid())
  WHERE department = p_dept::public.department_type;
  PERFORM app_private.write_change('department_settings', 'update', p_dept, NULL, NULL, p || jsonb_build_object('department', p_dept));
END $$;
REVOKE ALL ON FUNCTION public.save_department_settings(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_department_settings(text, jsonb) TO authenticated;


COMMIT;
