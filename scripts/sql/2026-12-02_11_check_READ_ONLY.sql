-- 2026-12-02_11_check_READ_ONLY.sql
-- Read-only health check after running 2026-12-02_10_self_maintaining.sql.
-- Changes nothing. Every row should say ok.
SELECT 'scheduled jobs' AS check,
       CASE WHEN count(*) FILTER (WHERE jobname IN ('auto-mark-absent','deactivate-expired-personnel','monthly-data-cleanup','weekly-backup')) = 4
            THEN 'ok' ELSE 'MISSING: ' || coalesce(string_agg(jobname, ', '), 'none') END AS result
FROM cron.job
UNION ALL
SELECT 'masters', CASE WHEN count(*) >= 2 THEN 'ok (' || count(*) || ')' ELSE 'only ' || count(*) || ': make another admin a Master in the app' END
FROM public.personnel WHERE role = 'master' AND is_active
UNION ALL
SELECT 'holidays known until', (SELECT max(date)::text FROM app_private.public_holidays)
UNION ALL
SELECT 'last backup', coalesce((SELECT max(taken_at)::text FROM app_private.backups), 'none yet')
UNION ALL
SELECT 'last keep-alive', (SELECT last_ping::text FROM app_private.heartbeat WHERE id = 1)
UNION ALL
SELECT 'department settings', (SELECT count(*)::text || ' departments' FROM public.department_settings)
UNION ALL
SELECT 'activity log admin-only', CASE WHEN EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'audit_log' AND policyname = 'audit_log_select' AND qual LIKE '%me_role%') THEN 'ok' ELSE 'CHECK audit_log_select policy' END;
