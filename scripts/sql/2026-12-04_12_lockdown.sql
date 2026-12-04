-- 2026-12-04_12_lockdown.sql
-- Tightening after the 4 Dec audit. Changes no data and no app behaviour.
--  1. Signed-out visitors can no longer call the 2 Dec functions (each already
--     refused them inside; this removes them from the public list too).
--     heartbeat stays public for the keep-alive job; signup_open_batches stays
--     public for the sign-up screen.
--  2. The original reset-password, delete-login and check-in functions (kept
--     inside app_private and wrapped by stricter public versions) can no longer
--     be called directly by any signed-in user. The public versions still work
--     because they run as the database owner.
-- Undo: 2026-12-04_12b_lockdown_rollback.sql
BEGIN;

REVOKE EXECUTE ON FUNCTION public.set_admin_role(uuid, text)            FROM anon;
REVOKE EXECUTE ON FUNCTION public.list_public_holidays(date, date)      FROM anon;
REVOKE EXECUTE ON FUNCTION public.add_public_holidays(jsonb)            FROM anon;
REVOKE EXECUTE ON FUNCTION public.stale_photo_ids()                     FROM anon;
REVOKE EXECUTE ON FUNCTION public.system_status()                       FROM anon;
REVOKE EXECUTE ON FUNCTION public.latest_backup()                       FROM anon;
REVOKE EXECUTE ON FUNCTION public.save_department_settings(text, jsonb) FROM anon;

DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'app_private' AND p.proname LIKE '\_orig\_%'
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;

COMMIT;
