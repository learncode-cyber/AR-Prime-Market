CREATE OR REPLACE FUNCTION public.testkit_expect(label text, want boolean, stmt text) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE ok boolean := true; msg text := '';
BEGIN
  BEGIN EXECUTE stmt; EXCEPTION WHEN OTHERS THEN ok := false; msg := SQLERRM; END;
  IF ok = want THEN RAISE NOTICE 'PASS  %', label;
  ELSE RAISE NOTICE 'FAIL  %  (expected %, got %)  %', label, want, ok, msg; END IF;
END $f$;
INSERT INTO public.user_roles(user_id, role) VALUES
  ('11111111-1111-1111-1111-111111111111','admin'),
  ('22222222-2222-2222-2222-222222222222','user') ON CONFLICT DO NOTHING;
INSERT INTO public.page_views(path,country) VALUES ('/seed','BD');
SET ROLE anon;
SELECT public.testkit_expect('anon cannot read page_views', false, 'SELECT count(*) FROM public.page_views');
SELECT public.testkit_expect('anon cannot insert page_views', false, $q$INSERT INTO public.page_views(path) VALUES ('/x')$q$);
SELECT public.testkit_expect('anon cannot read performance_metrics', false, 'SELECT count(*) FROM public.performance_metrics');
SELECT public.testkit_expect('anon can read fx_rates (public rates, intentional)', true, 'SELECT count(*) FROM public.fx_rates');
RESET ROLE;
SET ROLE service_role;
SELECT public.testkit_expect('service_role can insert page_views (server writer)', true, $q$INSERT INTO public.page_views(path,country) VALUES ('/svc','US')$q$);
SELECT public.testkit_expect('service_role can write performance_metrics', true, $q$INSERT INTO public.performance_metrics(stage_name,execution_time_ms,task_type) VALUES ('s',5,'t')$q$);
SELECT public.testkit_expect('service_role can call get_agent_memory_context', true, 'SELECT public.get_agent_memory_context(5,5)');
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
SELECT public.testkit_expect('normal user cannot insert page_views', false, $q$INSERT INTO public.page_views(path) VALUES ('/u')$q$);
SELECT public.testkit_expect('normal user cannot read performance_metrics', false, 'SELECT count(*) FROM public.performance_metrics');
RESET ROLE;
DO $$ DECLARE n int; BEGIN
  SET ROLE authenticated; PERFORM set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
  SELECT count(*) INTO n FROM public.page_views; RESET ROLE;
  RAISE NOTICE '% normal user sees % page_views rows (expect 0)', CASE WHEN n=0 THEN 'PASS ' ELSE 'FAIL ' END, n;
END $$;
DO $$ DECLARE n int; BEGIN
  SET ROLE authenticated; PERFORM set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
  SELECT count(*) INTO n FROM public.page_views; RESET ROLE;
  RAISE NOTICE '% admin sees % page_views rows (expect > 0)', CASE WHEN n>0 THEN 'PASS ' ELSE 'FAIL ' END, n;
END $$;
DROP FUNCTION public.testkit_expect(text,boolean,text);
