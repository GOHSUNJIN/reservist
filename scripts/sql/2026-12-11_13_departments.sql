-- 2026-12-11_13_departments.sql
-- Masters can add, rename, archive and delete departments from the app.
--
-- The department column stays the same list type (department_type) it is today, so no
-- table, access rule or function has to be rebuilt. A new department adds its code to that
-- list, and its name, short code and check-in style live in the new public.departments table.
--
--  * Check-in style (kind): 'ops_security' = 4 check-ins a day with adjustable times,
--    'cas' = 2 check-ins a day. 'lnf' (Saturdays, Monday cycles) is kept for
--    Logistics & Finance only.
--  * Archive: closes the department to new sign-ups and moves. People already in it keep
--    working until their cycle ends. Restore reopens it.
--  * Delete: only when the department is archived and has never had anyone in it
--    (no people, no sign-ups). Its empty cycles and settings go with it.
--    The code itself stays in the list type (Postgres cannot remove list values); it is
--    simply unused, and adding a department with the same short code reuses it.
--
-- Undo: 2026-12-11_13b_departments_rollback.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.departments (
  slug          text PRIMARY KEY CHECK (slug ~ '^[a-z][a-z0-9_]{1,23}$'),
  label         text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 2 AND 40),
  short_code    text NOT NULL CHECK (short_code ~ '^[A-Z][A-Z0-9]{1,4}$'),
  kind          text NOT NULL CHECK (kind IN ('ops_security', 'cas', 'lnf')),
  sort_order    integer NOT NULL DEFAULT 100,
  archived_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  created_by    text
);
CREATE UNIQUE INDEX IF NOT EXISTS departments_label_key ON public.departments (lower(btrim(label)));
CREATE UNIQUE INDEX IF NOT EXISTS departments_short_key ON public.departments (short_code);

INSERT INTO public.departments (slug, label, short_code, kind, sort_order) VALUES
  ('ops_security', 'Ops Security',        'OPS', 'ops_security', 1),
  ('cas',          'Crime Prevention',    'CAS', 'cas',          2),
  ('lnf',          'Logistics & Finance', 'LNF', 'lnf',          3)
ON CONFLICT (slug) DO NOTHING;

-- Everyone can read the list (the sign-up screen needs it before log in). Only the functions below write.
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS departments_read ON public.departments;
CREATE POLICY departments_read ON public.departments FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.departments FROM anon, authenticated;
GRANT SELECT ON public.departments TO anon, authenticated;

-- A department is open to new people when it exists and is not archived.
CREATE OR REPLACE FUNCTION app_private.is_valid_dept(p_dept text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_enum e
                 WHERE e.enumtypid = 'public.department_type'::regtype AND e.enumlabel = p_dept)
     AND EXISTS (SELECT 1 FROM public.departments d WHERE d.slug = p_dept AND d.archived_at IS NULL)
$$;

-- New sign-ups cannot pick an archived department, even by calling the API directly.
CREATE OR REPLACE FUNCTION app_private.signup_dept_open()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT app_private.is_valid_dept(NEW.department::text) THEN
    RAISE EXCEPTION 'This department is not taking sign-ups.' USING ERRCODE = '22023', HINT = 'dept_closed';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS signup_dept_open ON public.signup_requests;
CREATE TRIGGER signup_dept_open BEFORE INSERT ON public.signup_requests
  FOR EACH ROW EXECUTE FUNCTION app_private.signup_dept_open();

-- ── Masters: add ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.add_department(p_label text, p_short text, p_kind text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_label text := btrim(coalesce(p_label, ''));
        v_short text := upper(btrim(coalesce(p_short, '')));
        v_slug  text;
BEGIN
  IF NOT app_private.is_master() THEN
    RAISE EXCEPTION 'Only Masters can add departments.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_label) NOT BETWEEN 2 AND 40 THEN
    RAISE EXCEPTION 'Department name must be 2 to 40 characters.' USING ERRCODE = '22023';
  END IF;
  IF v_short !~ '^[A-Z][A-Z0-9]{1,4}$' THEN
    RAISE EXCEPTION 'Short code must be 2 to 5 letters or numbers, starting with a letter.' USING ERRCODE = '22023';
  END IF;
  IF p_kind NOT IN ('ops_security', 'cas') THEN
    RAISE EXCEPTION 'Pick 4 or 2 check-ins a day.' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.departments) >= 20 THEN
    RAISE EXCEPTION 'You can have up to 20 departments. Delete an unused one first.' USING ERRCODE = '54000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.departments WHERE lower(btrim(label)) = lower(v_label)) THEN
    RAISE EXCEPTION 'A department with that name already exists.' USING ERRCODE = '23505';
  END IF;
  IF EXISTS (SELECT 1 FROM public.departments WHERE short_code = v_short) THEN
    RAISE EXCEPTION 'That short code is already used.' USING ERRCODE = '23505';
  END IF;
  v_slug := lower(v_short);
  IF EXISTS (SELECT 1 FROM public.departments WHERE slug = v_slug) THEN
    RAISE EXCEPTION 'That short code is already used.' USING ERRCODE = '23505';
  END IF;
  -- Add the code to the department list. It can be used from the next request on.
  EXECUTE format('ALTER TYPE public.department_type ADD VALUE IF NOT EXISTS %L', v_slug);
  INSERT INTO public.departments (slug, label, short_code, kind, sort_order, created_by)
  VALUES (v_slug, v_label, v_short, p_kind,
          coalesce((SELECT max(sort_order) FROM public.departments), 0) + 1,
          (SELECT name FROM public.personnel WHERE id = app_private.me_pid()));
  PERFORM app_private.write_change('departments', 'insert', v_slug, NULL, NULL,
          jsonb_build_object('label', v_label, 'short_code', v_short, 'kind', p_kind));
  RETURN v_slug;
END $$;

-- ── Masters: rename (name and short code; the check-in style is fixed once people use it) ──
CREATE OR REPLACE FUNCTION public.rename_department(p_slug text, p_label text, p_short text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_label text := btrim(coalesce(p_label, ''));
        v_short text := upper(btrim(coalesce(p_short, '')));
BEGIN
  IF NOT app_private.is_master() THEN
    RAISE EXCEPTION 'Only Masters can rename departments.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.departments WHERE slug = p_slug) THEN
    RAISE EXCEPTION 'Department not found.' USING ERRCODE = 'P0002';
  END IF;
  IF char_length(v_label) NOT BETWEEN 2 AND 40 THEN
    RAISE EXCEPTION 'Department name must be 2 to 40 characters.' USING ERRCODE = '22023';
  END IF;
  IF v_short !~ '^[A-Z][A-Z0-9]{1,4}$' THEN
    RAISE EXCEPTION 'Short code must be 2 to 5 letters or numbers, starting with a letter.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.departments WHERE lower(btrim(label)) = lower(v_label) AND slug <> p_slug) THEN
    RAISE EXCEPTION 'A department with that name already exists.' USING ERRCODE = '23505';
  END IF;
  IF EXISTS (SELECT 1 FROM public.departments WHERE short_code = v_short AND slug <> p_slug) THEN
    RAISE EXCEPTION 'That short code is already used.' USING ERRCODE = '23505';
  END IF;
  UPDATE public.departments SET label = v_label, short_code = v_short WHERE slug = p_slug;
  PERFORM app_private.write_change('departments', 'update', p_slug, NULL, NULL,
          jsonb_build_object('label', v_label, 'short_code', v_short));
END $$;

-- ── Masters: archive or restore ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_department_archived(p_slug text, p_archived boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT app_private.is_master() THEN
    RAISE EXCEPTION 'Only Masters can archive departments.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.departments WHERE slug = p_slug) THEN
    RAISE EXCEPTION 'Department not found.' USING ERRCODE = 'P0002';
  END IF;
  IF p_archived AND NOT EXISTS (SELECT 1 FROM public.departments WHERE archived_at IS NULL AND slug <> p_slug) THEN
    RAISE EXCEPTION 'Keep at least one department open.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.departments SET archived_at = CASE WHEN p_archived THEN coalesce(archived_at, now()) END
  WHERE slug = p_slug;
  PERFORM app_private.write_change('departments', CASE WHEN p_archived THEN 'archive' ELSE 'restore' END,
          p_slug, NULL, NULL, NULL);
END $$;

-- ── Masters: delete an archived, never-used department ─────────────────────
CREATE OR REPLACE FUNCTION public.delete_department(p_slug text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT app_private.is_master() THEN
    RAISE EXCEPTION 'Only Masters can delete departments.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.departments WHERE slug = p_slug) THEN
    RAISE EXCEPTION 'Department not found.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.departments WHERE slug = p_slug AND archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Archive the department before deleting it.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.personnel WHERE department::text = p_slug)
     OR EXISTS (SELECT 1 FROM public.signup_requests WHERE department::text = p_slug) THEN
    RAISE EXCEPTION 'This department has people or sign-up history, so it can only stay archived.'
      USING ERRCODE = '23503', HINT = 'dept_in_use';
  END IF;
  DELETE FROM public.no_report_days      WHERE department::text = p_slug;
  DELETE FROM public.batches             WHERE department::text = p_slug;
  DELETE FROM public.department_settings WHERE department::text = p_slug;
  DELETE FROM public.departments         WHERE slug = p_slug;
  PERFORM app_private.write_change('departments', 'delete', p_slug, NULL, NULL, NULL);
END $$;

-- Signed-in Masters only. Signed-out visitors and other users get nothing from these.
REVOKE ALL ON FUNCTION public.add_department(text, text, text)           FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rename_department(text, text, text)        FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_department_archived(text, boolean)     FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_department(text)                    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_department(text, text, text)        TO authenticated;
GRANT EXECUTE ON FUNCTION public.rename_department(text, text, text)     TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_department_archived(text, boolean)  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_department(text)                 TO authenticated;
REVOKE ALL ON FUNCTION app_private.signup_dept_open() FROM PUBLIC, anon, authenticated;

COMMIT;
