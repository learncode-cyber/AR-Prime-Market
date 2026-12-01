-- Stand-ins for live functions that the repo's migrations do not recreate (defined in migrations
-- that were applied to live but are not replayed here). Same signatures as the proposed lock-down.
DO $$ BEGIN CREATE TYPE public.security_event_kind AS ENUM ('auth_failure','rate_limit','other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE OR REPLACE FUNCTION public.upsert_agent_learning(p_scope text,p_category text,p_key text,p_value text,p_importance integer DEFAULT 5,p_source_agent text DEFAULT NULL,p_source_ref text DEFAULT NULL,p_tags text[] DEFAULT '{}',p_lock boolean DEFAULT false)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT gen_random_uuid() $$;
CREATE OR REPLACE FUNCTION public.get_agent_memory_context(p_directive_limit integer DEFAULT 20,p_research_limit integer DEFAULT 10)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT '{"directives":[]}'::jsonb $$;
CREATE OR REPLACE FUNCTION public.get_agent_memory_context(p_directive_limit integer DEFAULT 20,p_research_limit integer DEFAULT 10,p_learning_limit integer DEFAULT 30,p_scope text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT '{"directives":[]}'::jsonb $$;
CREATE OR REPLACE FUNCTION public.run_stock_sync_cron() RETURNS bigint LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT 1::bigint $$;
CREATE OR REPLACE FUNCTION public.log_security_event(p_kind public.security_event_kind,p_severity public.security_threat_level,p_source text,p_endpoint text DEFAULT NULL,p_user_id uuid DEFAULT NULL,p_ip text DEFAULT NULL,p_user_agent text DEFAULT NULL,p_details jsonb DEFAULT '{}'::jsonb)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT gen_random_uuid() $$;
CREATE OR REPLACE FUNCTION public.create_order(p_items jsonb) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT '{}'::jsonb $$;
