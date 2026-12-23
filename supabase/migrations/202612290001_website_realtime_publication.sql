-- Add public.site_submissions and public.notifications to the supabase_realtime publication
-- so the single leader-elected client Realtime branch channel receives live invalidation pings.
BEGIN;

DO $$
DECLARE
  v_t text;
  v_tables text[] := ARRAY[
    'site_submissions',
    'notifications'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_t IN ARRAY v_tables LOOP
      IF to_regclass(format('public.%I', v_t)) IS NOT NULL
         AND NOT EXISTS (
           SELECT 1
           FROM pg_publication_tables
           WHERE pubname = 'supabase_realtime'
             AND schemaname = 'public'
             AND tablename = v_t
         ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_t);
      END IF;
    END LOOP;
  END IF;
END $$;

COMMIT;
