-- Additive, idempotent schema enhancement for grouped notification center & history.
-- Preserves existing columns (including public.notifications.category = BusinessCategory)
-- and RLS policies without breaking legacy readers/writers.

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS channels text[] DEFAULT ARRAY['in_app']::text[],
  ADD COLUMN IF NOT EXISTS severity text DEFAULT 'info',
  ADD COLUMN IF NOT EXISTS notif_category text DEFAULT 'activity',
  ADD COLUMN IF NOT EXISTS group_key text,
  ADD COLUMN IF NOT EXISTS occurrence_count integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS first_occurred_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS last_occurred_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS read_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS entity_label text,
  ADD COLUMN IF NOT EXISTS nav_target jsonb;

UPDATE public.notifications
SET
  first_occurred_at = COALESCE(first_occurred_at, created_at, now()),
  last_occurred_at = COALESCE(last_occurred_at, updated_at, created_at, now()),
  read_at = CASE WHEN is_read = true AND read_at IS NULL THEN COALESCE(updated_at, now()) ELSE read_at END
WHERE first_occurred_at IS NULL OR last_occurred_at IS NULL OR (is_read = true AND read_at IS NULL);

CREATE INDEX IF NOT EXISTS idx_notifications_workspace_history
  ON public.notifications (business_id, branch_id, archived_at, last_occurred_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_group_key
  ON public.notifications (business_id, branch_id, group_key)
  WHERE group_key IS NOT NULL AND deleted_at IS NULL;
