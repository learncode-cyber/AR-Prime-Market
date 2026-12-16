-- Module 24 Phase 1: Performance Metrics Infrastructure
-- Creates the table (it did not exist) and restricts access to the service role.
-- The previous version had no TO clause, so its USING (true) policy applied to PUBLIC.
CREATE TABLE IF NOT EXISTS public.performance_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_type text NOT NULL,
  execution_time_ms integer NOT NULL CHECK (execution_time_ms >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.performance_metrics ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.performance_metrics FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.performance_metrics TO service_role;

DROP POLICY IF EXISTS "Service role can access metrics" ON public.performance_metrics;
CREATE POLICY "Service role can access metrics"
  ON public.performance_metrics FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- Index for analysis queries
CREATE INDEX IF NOT EXISTS idx_perf_metrics_execution_time ON public.performance_metrics(execution_time_ms DESC);
CREATE INDEX IF NOT EXISTS idx_perf_metrics_task_type ON public.performance_metrics(task_type);
