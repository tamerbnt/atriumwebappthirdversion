-- Rollback for 202612280001_tier_b_notes_checklist_and_task_indexes
-- Note: re_inspections.checklist existed in baseline and is NOT dropped.
DROP INDEX IF EXISTS public.idx_automation_rules_business_id;
DROP INDEX IF EXISTS public.idx_task_recurrences_business_active;
DROP INDEX IF EXISTS public.idx_task_activity_task_id;
DROP INDEX IF EXISTS public.idx_task_comments_task_active;
DROP INDEX IF EXISTS public.idx_task_checklist_items_task_active;
DROP INDEX IF EXISTS public.idx_task_assignees_task_active;
DROP INDEX IF EXISTS public.idx_tasks_branch_updated_active;
DROP INDEX IF EXISTS public.idx_tasks_business_updated_active;

ALTER TABLE IF EXISTS public.logistics_parcels
  DROP COLUMN IF EXISTS notes;

ALTER TABLE IF EXISTS public.pm_projects
  DROP COLUMN IF EXISTS notes;
