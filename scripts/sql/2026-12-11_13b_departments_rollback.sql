-- 2026-12-11_13b_departments_rollback.sql — undoes 2026-12-11_13_departments.sql
-- Codes of departments added since stay in the department list type (Postgres cannot remove
-- list values). People already placed in an added department keep that value.
BEGIN;
DROP FUNCTION IF EXISTS public.add_department(text, text, text);
DROP FUNCTION IF EXISTS public.rename_department(text, text, text);
DROP FUNCTION IF EXISTS public.set_department_archived(text, boolean);
DROP FUNCTION IF EXISTS public.delete_department(text);
DROP TRIGGER IF EXISTS signup_dept_open ON public.signup_requests;
DROP FUNCTION IF EXISTS app_private.signup_dept_open();
CREATE OR REPLACE FUNCTION app_private.is_valid_dept(p_dept text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_enum e
                 WHERE e.enumtypid = 'public.department_type'::regtype AND e.enumlabel = p_dept)
$$;
DROP TABLE IF EXISTS public.departments;
COMMIT;
