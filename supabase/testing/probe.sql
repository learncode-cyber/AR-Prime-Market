SELECT 'upsert_agent_learning' fn, has_function_privilege('anon','public.upsert_agent_learning(text,text,text,text,integer,text,text,text[],boolean)','EXECUTE') anon_can_execute
UNION ALL SELECT 'get_agent_memory_context(2 args)', has_function_privilege('anon','public.get_agent_memory_context(integer,integer)','EXECUTE')
UNION ALL SELECT 'get_agent_memory_context(4 args)', has_function_privilege('anon','public.get_agent_memory_context(integer,integer,integer,text)','EXECUTE')
UNION ALL SELECT 'run_stock_sync_cron', has_function_privilege('anon','public.run_stock_sync_cron()','EXECUTE')
UNION ALL SELECT 'log_security_event', has_function_privilege('anon','public.log_security_event(public.security_event_kind,public.security_threat_level,text,text,uuid,text,text,jsonb)','EXECUTE')
UNION ALL SELECT 'create_order (must stay public)', has_function_privilege('anon','public.create_order(jsonb)','EXECUTE');
