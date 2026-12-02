-- 2026-12-02_10b_self_maintaining_rollback.sql
-- Undoes 2026-12-02_10_self_maintaining.sql. Run in Supabase > SQL Editor.
-- Keeps: holidays already added to app_private.public_holidays (harmless), and
-- any records already cleared by the monthly clean-up (that cannot be undone;
-- restore from a downloaded backup if needed).
-- Deletes: department_settings (the app falls back to its built-in text) and
-- the in-database backups. Download a backup first if you want to keep one.
BEGIN;

DO $$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.unschedule(j.jobname) FROM cron.job j WHERE j.jobname IN ('monthly-data-cleanup', 'weekly-backup');
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.save_department_settings(text, jsonb);
DROP TABLE IF EXISTS public.department_settings;

DROP FUNCTION IF EXISTS public.latest_backup();
DROP FUNCTION IF EXISTS public.system_status();
DROP FUNCTION IF EXISTS public.heartbeat();
DROP FUNCTION IF EXISTS app_private.take_backup();
DROP TABLE IF EXISTS app_private.backups;
DROP TABLE IF EXISTS app_private.heartbeat;

DROP FUNCTION IF EXISTS app_private.apply_retention(int);
-- personnel.anonymised_at is kept so cleared records stay marked

DROP FUNCTION IF EXISTS public.stale_photo_ids();

DROP FUNCTION IF EXISTS public.add_public_holidays(jsonb);
DROP FUNCTION IF EXISTS public.list_public_holidays(date, date);

DROP TRIGGER IF EXISTS last_master_guard ON public.personnel;
DROP FUNCTION IF EXISTS app_private.last_master_guard();
DROP FUNCTION IF EXISTS public.set_admin_role(uuid, text);

COMMIT;
