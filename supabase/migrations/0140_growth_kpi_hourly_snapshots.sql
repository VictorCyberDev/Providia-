-- 0140: internal, aggregate-only Providia growth time series.
-- One hourly row stores only the service-role growth funnel snapshot.
-- Does not create user-level behavioural histories or fabricate activation/ROI.
CREATE TABLE IF NOT EXISTS public.growth_kpi_snapshots (
  slot timestamptz PRIMARY KEY,
  captured_at timestamptz NOT NULL DEFAULT now(),
  snapshot_source text NOT NULL DEFAULT 'growth_funnel_truth_snapshot_v1',
  metrics jsonb NOT NULL
);
ALTER TABLE public.growth_kpi_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.growth_kpi_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.growth_kpi_snapshots TO service_role;
CREATE INDEX IF NOT EXISTS growth_kpi_snapshots_captured_desc
  ON public.growth_kpi_snapshots(captured_at DESC);

-- Repeated production migrations must not create duplicate schedules.
DO $schedule$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname='growth-kpi-snapshot-hourly') THEN
    PERFORM cron.schedule(
      'growth-kpi-snapshot-hourly',
      '5 * * * *',
      $job$
      INSERT INTO public.growth_kpi_snapshots(slot,captured_at,metrics)
      VALUES(date_trunc('hour',now()),now(),public.growth_funnel_truth_snapshot())
      ON CONFLICT(slot) DO UPDATE
        SET captured_at=EXCLUDED.captured_at,metrics=EXCLUDED.metrics;
      $job$
    );
  END IF;
END
$schedule$;

-- Capture one independently verifiable initial baseline; no inferred future users.
INSERT INTO public.growth_kpi_snapshots(slot,captured_at,metrics)
VALUES(date_trunc('hour',now()),now(),public.growth_funnel_truth_snapshot())
ON CONFLICT(slot) DO UPDATE
  SET captured_at=EXCLUDED.captured_at, metrics=EXCLUDED.metrics;

-- Rollback, if authorized: SELECT cron.unschedule('growth-kpi-snapshot-hourly');
-- After unscheduling, DROP TABLE public.growth_kpi_snapshots; only if no retained reports need it.
