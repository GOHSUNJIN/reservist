-- 2026-12-04_12b_lockdown_rollback.sql — undoes 2026-12-04_12_lockdown.sql
BEGIN;
GRANT EXECUTE ON FUNCTION public.set_admin_role(uuid, text)            TO anon;
GRANT EXECUTE ON FUNCTION public.list_public_holidays(date, date)      TO anon;
GRANT EXECUTE ON FUNCTION public.add_public_holidays(jsonb)            TO anon;
GRANT EXECUTE ON FUNCTION public.stale_photo_ids()                     TO anon;
GRANT EXECUTE ON FUNCTION public.system_status()                       TO anon;
GRANT EXECUTE ON FUNCTION public.latest_backup()                       TO anon;
GRANT EXECUTE ON FUNCTION public.save_department_settings(text, jsonb) TO anon;
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'app_private' AND p.proname LIKE '\_orig\_%'
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated', f);
  END LOOP;
END $$;
COMMIT;
