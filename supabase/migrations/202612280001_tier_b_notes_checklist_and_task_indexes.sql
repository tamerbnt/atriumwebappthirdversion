-- ============================================================================
-- Atrium Tier B Additive Migration (Safe & Idempotent)
-- Migration: 202612280001_tier_b_notes_checklist_and_task_indexes
-- ============================================================================
-- Purpose:
--   1. Add real persisted columns for executive project directives
--      (pm_projects.notes) and optional future-proofing column for logistics
--      parcel notes (logistics_parcels.notes, currently packed in `commune`).
--      Also ensures re_inspections.checklist exists (already present in baseline).
--   2. Add hot-path read indexes supporting tasksService.hydrateWorkspaceFromSupabase
--      and branch/business sync queries.
--
-- Safety:
--   - Non-destructive: ONLY ADD COLUMN IF NOT EXISTS and CREATE INDEX IF NOT EXISTS.
--   - Guards index creation with to_regclass(...) IS NOT NULL and column checks.
--   - Safe to re-run in Supabase SQL Editor.
-- ============================================================================

-- 1. Additive columns
ALTER TABLE IF EXISTS public.pm_projects
  ADD COLUMN IF NOT EXISTS notes text;

ALTER TABLE IF EXISTS public.re_inspections
  ADD COLUMN IF NOT EXISTS checklist jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE IF EXISTS public.logistics_parcels
  ADD COLUMN IF NOT EXISTS notes text;

-- 2. Read-path indexes for task workspace hydration (guarded against missing tables/columns)
DO $$
BEGIN
  IF to_regclass('public.tasks') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'business_id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'updated_at')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'deleted_at')
  THEN
    CREATE INDEX IF NOT EXISTS idx_tasks_business_updated_active
      ON public.tasks (business_id, updated_at DESC, id DESC)
      WHERE deleted_at IS NULL;
  END IF;

  IF to_regclass('public.tasks') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'branch_id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'updated_at')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tasks' AND column_name = 'deleted_at')
  THEN
    CREATE INDEX IF NOT EXISTS idx_tasks_branch_updated_active
      ON public.tasks (branch_id, updated_at DESC, id DESC)
      WHERE deleted_at IS NULL;
  END IF;

  IF to_regclass('public.task_assignees') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'task_assignees' AND column_name = 'task_id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'task_assignees' AND column_name = 'deleted_at')
  THEN
    CREATE INDEX IF NOT EXISTS idx_task_assignees_task_active
      ON public.task_assignees (task_id)
      WHERE deleted_at IS NULL;
  END IF;

  IF to_regclass('public.task_checklist_items') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'task_checklist_items' AND column_name = 'task_id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'task_checklist_items' AND column_name = 'deleted_at')
  THEN
    CREATE INDEX IF NOT EXISTS idx_task_checklist_items_task_active
      ON public.task_checklist_items (task_id)
      WHERE deleted_at IS NULL;
  END IF;

  IF to_regclass('public.task_comments') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'task_comments' AND column_name = 'task_id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'task_comments' AND column_name = 'deleted_at')
  THEN
    CREATE INDEX IF NOT EXISTS idx_task_comments_task_active
      ON public.task_comments (task_id)
      WHERE deleted_at IS NULL;
  END IF;

  IF to_regclass('public.task_activity') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'task_activity' AND column_name = 'task_id')
  THEN
    CREATE INDEX IF NOT EXISTS idx_task_activity_task_id
      ON public.task_activity (task_id);
  END IF;

  IF to_regclass('public.task_recurrences') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'task_recurrences' AND column_name = 'business_id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'task_recurrences' AND column_name = 'deleted_at')
  THEN
    CREATE INDEX IF NOT EXISTS idx_task_recurrences_business_active
      ON public.task_recurrences (business_id)
      WHERE deleted_at IS NULL;
  END IF;

  IF to_regclass('public.automation_rules') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'automation_rules' AND column_name = 'business_id')
  THEN
    CREATE INDEX IF NOT EXISTS idx_automation_rules_business_id
      ON public.automation_rules (business_id);
  END IF;
END $$;
