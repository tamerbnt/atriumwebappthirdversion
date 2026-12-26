import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Circle,
  Eye,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { Button } from '@/atrium/core';
import { UniversalDataCollection, ColumnDefinition } from '../../ui/collection';
import {
  ScreenCollectionToolbar,
  KineticSlideOverInspector,
  InspectorCard,
  InspectorKeyValue,
  InspectorListItem,
  InspectorSection,
  InspectorWideButton,
  KineticRowData,
  KineticRowFanAction,
  KineticDetailAction,
  computeInitialsColor,
  extractInitials,
  downloadCsvSafe,
} from '../../ui/kinetic';
import { tasksService, ARCHIVE_DAYS_THRESHOLD } from '../../../lib/supabase/services/tasksService';
import {
  selectCurrentStaffFromState,
  showToast,
  useAtriumSelector,
} from '../../../services/store';
import { useIsReadOnlyAuditor } from '../../../hooks/useIsReadOnlyAuditor';
import { toAlgiersDateString } from '../../../utils/categoryContextRegistry';
import type { AtriumTask, SupportedLanguage } from '../../../types/index';

function normalizeScopedBranchId(branchId?: string | null): string | null {
  if (!branchId || branchId === 'all' || branchId === 'All') return null;
  return branchId;
}

export function useArchivedTasksCount(businessId: string, branchId?: string | null): number {
  const scopedBranchId = normalizeScopedBranchId(branchId);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || ev.key === 'atrium_tasks_cache_v1') bump();
    };
    window.addEventListener('atrium:tasks-updated', bump);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('atrium:tasks-updated', bump);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return useMemo(() => {
    if (!businessId) return 0;
    return tasksService.listArchivedTasks({
      businessId,
      branchId: scopedBranchId,
    }).length;
  }, [businessId, scopedBranchId, version]);
}

export interface ArchivedTasksHistoryPanelProps {
  businessId: string;
  branchId?: string | null;
  language: SupportedLanguage;
  onCountChange?: (count: number) => void;
}

export const ArchivedTasksHistoryPanel: React.FC<ArchivedTasksHistoryPanelProps> = ({
  businessId,
  branchId,
  language,
  onCountChange,
}) => {
  const isAr = language === 'ar';
  const isEn = language === 'en';
  const L = useCallback(
    (en: string, fr: string, ar: string) => (isAr ? ar : isEn ? en : fr),
    [isAr, isEn]
  );

  const scopedBranchId = normalizeScopedBranchId(branchId);
  const isReadOnlyAuditor = useIsReadOnlyAuditor();

  const { staffList, currentUser } = useAtriumSelector((s) => ({
    staffList: selectCurrentStaffFromState(s),
    currentUser: s.currentUser,
  }));

  const actorStaffId = currentUser?.id || staffList[0]?.id || 'staff_owner';

  const [refreshTick, setRefreshTick] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'done' | 'cancelled'>('all');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [sortBy, setSortBy] = useState<string>('archivedAt');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [drawerOpenerEl, setDrawerOpenerEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const bump = () => setRefreshTick((v) => v + 1);
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || ev.key === 'atrium_tasks_cache_v1') bump();
    };
    window.addEventListener('atrium:tasks-updated', bump);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('atrium:tasks-updated', bump);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const staffById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of staffList) {
      map.set(m.id, m.fullName);
    }
    return map;
  }, [staffList]);

  const archivedTasks = useMemo(() => {
    if (!businessId) return [];
    return tasksService.listArchivedTasks({
      businessId,
      branchId: scopedBranchId,
    });
  }, [businessId, scopedBranchId, refreshTick]);

  const archivableCount = useMemo(() => {
    if (!businessId) return 0;
    return tasksService.countArchivableCompletedTasks({
      businessId,
      branchId: scopedBranchId,
    });
  }, [businessId, scopedBranchId, refreshTick]);

  useEffect(() => {
    onCountChange?.(archivedTasks.length);
  }, [archivedTasks.length, onCountChange]);

  const counts = useMemo(() => {
    let done = 0;
    let cancelled = 0;
    for (const task of archivedTasks) {
      if (task.status === 'cancelled') cancelled += 1;
      else done += 1;
    }
    return { all: archivedTasks.length, done, cancelled };
  }, [archivedTasks]);

  const getAssigneeNames = useCallback(
    (task: AtriumTask): string => {
      if (!task.assignees || task.assignees.length === 0) {
        return L('Unassigned', 'Non assignée', 'غير مسندة');
      }
      return task.assignees
        .map((a) => staffById.get(a.staffId) || a.staffId)
        .join(', ');
    },
    [staffById, L]
  );

  const formatDateShort = useCallback(
    (iso?: string | null): string => {
      if (!iso) return '—';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return '—';
      const locale = isAr ? 'ar-DZ' : isEn ? 'en-GB' : 'fr-FR';
      return d.toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' });
    },
    [isAr, isEn]
  );

  const getStatusLabel = useCallback(
    (status: AtriumTask['status']): string => {
      if (status === 'cancelled') return L('Cancelled', 'Annulée', 'ملغاة');
      return L('Done', 'Terminée', 'مكتملة');
    },
    [L]
  );

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = archivedTasks.filter((task) => {
      if (statusFilter === 'done' && task.status !== 'done') return false;
      if (statusFilter === 'cancelled' && task.status !== 'cancelled') return false;
      if (q) {
        const assignees = getAssigneeNames(task).toLowerCase();
        const hay = `${task.title} ${task.description || ''} ${task.linkLabel || ''} ${assignees}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'title') {
        cmp = a.title.localeCompare(b.title);
      } else if (sortBy === 'status') {
        cmp = a.status.localeCompare(b.status);
      } else if (sortBy === 'completedAt') {
        const at = a.completedAt ? new Date(a.completedAt).getTime() : 0;
        const bt = b.completedAt ? new Date(b.completedAt).getTime() : 0;
        cmp = at - bt;
      } else {
        const at = a.archivedAt ? new Date(a.archivedAt).getTime() : 0;
        const bt = b.archivedAt ? new Date(b.archivedAt).getTime() : 0;
        cmp = at - bt;
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [archivedTasks, statusFilter, searchQuery, sortBy, sortDirection, getAssigneeNames]);

  const selectedTask = useMemo(
    () => archivedTasks.find((t) => t.id === selectedTaskId) || null,
    [archivedTasks, selectedTaskId]
  );

  const handleArchiveOld = useCallback(() => {
    if (isReadOnlyAuditor || !businessId) return;
    const result = tasksService.archiveOldCompletedTasksDetailed(businessId, new Date(), {
      branchId: scopedBranchId,
      actorStaffId,
    });
    setRefreshTick((v) => v + 1);
    if (result.count > 0) {
      showToast({
        type: 'success',
        title: L('Tasks archived', 'Tâches archivées', 'تمت أرشفة المهام'),
        message: L(
          `${result.count} completed tasks older than ${ARCHIVE_DAYS_THRESHOLD} days moved here safely.`,
          `${result.count} tâche(s) terminée(s) depuis plus de ${ARCHIVE_DAYS_THRESHOLD} jours déplacée(s) ici en toute sécurité.`,
          `تم نقل ${result.count} مهمة مكتملة أقدم من ${ARCHIVE_DAYS_THRESHOLD} يوماً إلى هنا بأمان.`
        ),
        hasUndo: true,
        undoLabel: L('Undo', 'Annuler', 'تراجع'),
        onUndo: () => {
          tasksService.unarchiveTasks({
            taskIds: result.archivedTaskIds,
            actorStaffId,
          });
          setRefreshTick((v) => v + 1);
        },
      });
    } else {
      showToast({
        type: 'info',
        title: L('Archive up to date', 'Archive à jour', 'الأرشيف محدّث'),
        message: L(
          `No completed tasks older than ${ARCHIVE_DAYS_THRESHOLD} days.`,
          `Aucune tâche terminée depuis plus de ${ARCHIVE_DAYS_THRESHOLD} jours.`,
          `لا توجد مهام مكتملة أقدم من ${ARCHIVE_DAYS_THRESHOLD} يوماً.`
        ),
      });
    }
  }, [isReadOnlyAuditor, businessId, scopedBranchId, actorStaffId, L]);

  const handleRestoreTask = useCallback(
    (task: AtriumTask) => {
      if (isReadOnlyAuditor) return;
      const restored = tasksService.unarchiveTask({
        taskId: task.id,
        actorStaffId,
      });
      if (!restored) return;
      if (selectedTaskId === task.id) {
        setSelectedTaskId(null);
      }
      setRefreshTick((v) => v + 1);
      showToast({
        type: 'success',
        title: L('Task restored', 'Tâche restaurée', 'تمت استعادة المهمة'),
        message: L(
          `"${task.title}" is back in Tasks with all its details.`,
          `« ${task.title} » est revenue dans les tâches avec tout son historique.`,
          `عادت "${task.title}" إلى المهام مع كامل تفاصيلها.`
        ),
      });
    },
    [isReadOnlyAuditor, actorStaffId, selectedTaskId, L]
  );

  const handleExportCsv = useCallback(() => {
    const headers = [
      L('Title', 'Titre', 'العنوان'),
      L('Status', 'Statut', 'الحالة'),
      L('Assignees', 'Assignés', 'المسند إليهم'),
      L('Linked Record', 'Élément lié', 'العنصر المرتبط'),
      L('Completed', 'Terminée le', 'تاريخ الإنجاز'),
      L('Archived', 'Archivée le', 'تاريخ الأرشفة'),
      L('Checklist', 'Checklist', 'قائمة التحقق'),
    ];
    const rows = filteredTasks.map((task) => {
      const doneCount = (task.checklist || []).filter((c) => c.done).length;
      const totalCount = (task.checklist || []).length;
      return [
        task.title,
        getStatusLabel(task.status),
        getAssigneeNames(task),
        task.linkLabel || '',
        task.completedAt ? task.completedAt.slice(0, 10) : '',
        task.archivedAt ? task.archivedAt.slice(0, 10) : '',
        totalCount > 0 ? `${doneCount}/${totalCount}` : '',
      ];
    });
    downloadCsvSafe(`archived_tasks_${toAlgiersDateString()}.csv`, headers, rows);
    showToast({
      type: 'success',
      title: L('CSV Exported', 'Export CSV prêt', 'تم تصدير CSV'),
      message: `${rows.length} ${L('archived tasks exported', 'tâches archivées exportées', 'مهمة مؤرشفة')}`,
    });
  }, [filteredTasks, getStatusLabel, getAssigneeNames, L]);

  const columns = useMemo<ColumnDefinition<AtriumTask>[]>(
    () => [
      {
        key: 'title',
        header: L('Task', 'Tâche', 'المهمة'),
        sortable: true,
        renderCell: (task) => (
          <div className="min-w-0">
            <div className="truncate font-medium text-[var(--ink)]">{task.title}</div>
            {task.linkLabel && (
              <div className="truncate t-cap text-[var(--muted)]">{task.linkLabel}</div>
            )}
          </div>
        ),
      },
      {
        key: 'assignees',
        header: L('Assignees', 'Équipe', 'الفريق'),
        renderCell: (task) => (
          <span className="truncate t-label text-[var(--muted)]">{getAssigneeNames(task)}</span>
        ),
      },
      {
        key: 'status',
        header: L('Status', 'Statut', 'الحالة'),
        sortable: true,
        renderCell: (task) => (
          <span className="inline-flex items-center gap-1.5 t-label text-[var(--ink)]">
            {task.status === 'cancelled' ? (
              <XCircle size={14} className="text-[var(--muted)]" aria-hidden="true" />
            ) : (
              <CheckCircle2 size={14} className="text-[var(--ok-fg)]" aria-hidden="true" />
            )}
            {getStatusLabel(task.status)}
          </span>
        ),
      },
      {
        key: 'completedAt',
        header: L('Completed', 'Terminée', 'تاريخ الإنجاز'),
        sortable: true,
        renderCell: (task) => (
          <span className="tabular-nums t-label text-[var(--muted)]">
            {formatDateShort(task.completedAt)}
          </span>
        ),
      },
      {
        key: 'archivedAt',
        header: L('Archived', 'Archivée', 'تاريخ الأرشفة'),
        sortable: true,
        renderCell: (task) => (
          <span className="tabular-nums t-label text-[var(--ink)]">
            {formatDateShort(task.archivedAt)}
          </span>
        ),
      },
    ],
    [L, getAssigneeNames, getStatusLabel, formatDateShort]
  );

  const getRowMeta = useCallback(
    (task: AtriumTask): Partial<KineticRowData> => {
      const checklistTotal = (task.checklist || []).length;
      const checklistDone = (task.checklist || []).filter((c) => c.done).length;
      const checklistSummary =
        checklistTotal > 0 ? `${checklistDone}/${checklistTotal}` : '—';
      return {
        title: task.title,
        subline: [getAssigneeNames(task), task.linkLabel].filter(Boolean).join(' · '),
        categoryLabel: getStatusLabel(task.status),
        statusLabel: getStatusLabel(task.status),
        statusVariant: task.status === 'cancelled' ? 'warning' : 'active',
        metricPrimary: formatDateShort(task.archivedAt),
        metricSecondary: formatDateShort(task.completedAt),
        detailCol1: {
          heading: L('Task', 'Tâche', 'المهمة'),
          primaryText: task.title,
          secondaryText: task.linkLabel || getStatusLabel(task.status),
        },
        detailCol2: {
          heading: L('Team & Checklist', 'Équipe & Checklist', 'الفريق والقائمة'),
          primaryText: getAssigneeNames(task),
          secondaryText:
            checklistTotal > 0
              ? `${L('Checklist', 'Checklist', 'القائمة')}: ${checklistSummary}`
              : L('No checklist', 'Sans checklist', 'بدون قائمة'),
        },
        detailCol3: {
          heading: L('Archived', 'Archivée', 'الأرشفة'),
          primaryText: formatDateShort(task.archivedAt),
          secondaryText: `${L('Done', 'Terminée', 'أنجزت')}: ${formatDateShort(task.completedAt)}`,
        },
      };
    },
    [L, getAssigneeNames, getStatusLabel, formatDateShort]
  );

  const getFanActions = useCallback(
    (task: AtriumTask): KineticRowFanAction[] => [
      {
        id: 'view',
        label: L('Details', 'Détails', 'التفاصيل'),
        icon: <Eye size={16} strokeWidth={2} aria-hidden="true" />,
        onClick: (e) => {
          setDrawerOpenerEl(e.currentTarget);
          setSelectedTaskId(task.id);
        },
      },
      ...(!isReadOnlyAuditor
        ? [
            {
              id: 'restore',
              label: L('Restore', 'Restaurer', 'استعادة'),
              icon: <RotateCcw size={16} strokeWidth={2} aria-hidden="true" />,
              onClick: () => handleRestoreTask(task),
            },
          ]
        : []),
    ],
    [L, isReadOnlyAuditor, handleRestoreTask]
  );

  const getDetailActions = useCallback(
    (task: AtriumTask): KineticDetailAction[] => [
      ...(!isReadOnlyAuditor
        ? [
            {
              id: 'restore',
              label: L('Restore to Tasks', 'Restaurer dans les tâches', 'استعادة إلى المهام'),
              icon: <RotateCcw size={15} strokeWidth={2} aria-hidden="true" />,
              onClick: () => handleRestoreTask(task),
            },
          ]
        : []),
    ],
    [L, isReadOnlyAuditor, handleRestoreTask]
  );

  const statusOptions = useMemo(
    () => [
      {
        value: 'all',
        'aria-label': L('All', 'Toutes', 'الكل'),
        label: (
          <span className="inline-flex items-center gap-1.5">
            <span>{L('All', 'Toutes', 'الكل')}</span>
            <span className="tabular-nums opacity-65">{counts.all}</span>
          </span>
        ),
      },
      {
        value: 'done',
        'aria-label': L('Done', 'Terminées', 'مكتملة'),
        label: (
          <span className="inline-flex items-center gap-1.5">
            <span>{L('Done', 'Terminées', 'مكتملة')}</span>
            <span className="tabular-nums opacity-65">{counts.done}</span>
          </span>
        ),
      },
      {
        value: 'cancelled',
        'aria-label': L('Cancelled', 'Annulées', 'ملغاة'),
        label: (
          <span className="inline-flex items-center gap-1.5">
            <span>{L('Cancelled', 'Annulées', 'ملغاة')}</span>
            <span className="tabular-nums opacity-65">{counts.cancelled}</span>
          </span>
        ),
      },
    ],
    [L, counts]
  );

  const formatEventType = useCallback(
    (eventType: string): string => {
      switch (eventType) {
        case 'created':
          return L('Created', 'Créée', 'تم الإنشاء');
        case 'archived':
          return L('Archived', 'Archivée', 'تمت الأرشفة');
        case 'unarchived':
          return L('Restored from archive', 'Restaurée depuis l’archive', 'استعيدت من الأرشيف');
        case 'status_changed':
          return L('Status updated', 'Statut mis à jour', 'تم تحديث الحالة');
        case 'reassigned':
          return L('Reassigned', 'Réassignée', 'تمت إعادة الإسناد');
        case 'claimed':
          return L('Claimed', 'Prise en charge', 'تم الاستلام');
        case 'comment_added':
          return L('Comment added', 'Commentaire ajouté', 'تمت إضافة تعليق');
        case 'checklist_toggled':
          return L('Checklist updated', 'Checklist mise à jour', 'تم تحديث قائمة التحقق');
        default:
          return eventType.replace(/_/g, ' ');
      }
    },
    [L]
  );

  const archiveButtonLabel =
    archivableCount > 0
      ? `${L('Archive 90d+', 'Archiver >90j', 'أرشفة +90 يوم')} (${archivableCount})`
      : L('Archive 90d+', 'Archiver >90j', 'أرشفة +90 يوم');

  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <ScreenCollectionToolbar
        ariaLabel={L('Task Archive', 'Archive des tâches', 'أرشيف المهام')}
        liveRegionText={`${filteredTasks.length} ${L('archived tasks', 'tâches archivées', 'مهمة مؤرشفة')}`}
        language={language}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder={L(
          'Search archived tasks...',
          'Rechercher une tâche archivée...',
          'بحث في المهام المؤرشفة...'
        )}
        statusOptions={statusOptions}
        statusValue={statusFilter}
        onStatusChange={(val) =>
          setStatusFilter(val === 'done' || val === 'cancelled' ? val : 'all')
        }
        viewMode={viewMode}
        onViewModeChange={(m) => setViewMode(m === 'grid' ? 'grid' : 'list')}
        showViewToggle={false}
        onExport={filteredTasks.length > 0 ? handleExportCsv : undefined}
        extraTrailingControls={
          !isReadOnlyAuditor ? (
            <Button
              type="button"
              tone={archivableCount > 0 ? 'accent' : 'soft'}
              size={36}
              leading={<Archive size={15} strokeWidth={1.9} aria-hidden="true" />}
              onClick={handleArchiveOld}
              data-testid="history-archive-old-tasks-btn"
            >
              {archiveButtonLabel}
            </Button>
          ) : undefined
        }
        onResetAllFilters={
          searchQuery.trim().length > 0 || statusFilter !== 'all'
            ? () => {
                setSearchQuery('');
                setStatusFilter('all');
              }
            : undefined
        }
      />

      <UniversalDataCollection<AtriumTask>
        items={filteredTasks}
        keyExtractor={(task) => task.id}
        viewMode={viewMode}
        pageSize={50}
        hideToolbar
        openItemId={selectedTaskId}
        columns={columns}
        sortBy={sortBy}
        sortDirection={sortDirection}
        onSortChange={(key, dir) => {
          setSortBy(key);
          setSortDirection(dir);
        }}
        onItemClick={(task, opener) => {
          setDrawerOpenerEl(opener || null);
          setSelectedTaskId(task.id);
        }}
        onViewDetails={(task, opener) => {
          setDrawerOpenerEl(opener || null);
          setSelectedTaskId(task.id);
        }}
        getRowMeta={getRowMeta}
        getFanActions={getFanActions}
        getDetailActions={getDetailActions}
        emptyIcon={<Archive size={22} strokeWidth={1.7} aria-hidden="true" />}
        emptyTitle={L(
          'No archived tasks yet',
          'Aucune tâche archivée',
          'لا توجد مهام مؤرشفة بعد'
        )}
        emptyDescription={
          archivableCount > 0
            ? L(
                `${archivableCount} completed tasks older than ${ARCHIVE_DAYS_THRESHOLD} days are ready to archive. Nothing is ever deleted and every task can be restored.`,
                `${archivableCount} tâche(s) terminée(s) depuis plus de ${ARCHIVE_DAYS_THRESHOLD} jours peuvent être archivées. Rien n’est supprimé et tout reste restaurable.`,
                `توجد ${archivableCount} مهمة مكتملة أقدم من ${ARCHIVE_DAYS_THRESHOLD} يوماً جاهزة للأرشفة. لا يتم حذف أي بيانات ويمكن استعادة كل مهمة.`
              )
            : L(
                `Completed tasks older than ${ARCHIVE_DAYS_THRESHOLD} days can be archived here safely without losing any checklists, comments, or history.`,
                `Les tâches terminées depuis plus de ${ARCHIVE_DAYS_THRESHOLD} jours peuvent être archivées ici sans perdre les checklists, commentaires ou historiques.`,
                `يمكن أرشفة المهام المكتملة الأقدم من ${ARCHIVE_DAYS_THRESHOLD} يوماً هنا بأمان دون فقدان القوائم أو التعليقات أو السجل.`
              )
        }
        hasActiveFilters={searchQuery.trim().length > 0 || statusFilter !== 'all'}
        onResetFilters={() => {
          setSearchQuery('');
          setStatusFilter('all');
        }}
      />

      <KineticSlideOverInspector<AtriumTask>
        chromeVariant="calm"
        isOpen={selectedTask !== null}
        item={selectedTask}
        allItems={filteredTasks}
        keyExtractor={(task) => task.id}
        openerElement={drawerOpenerEl}
        language={language}
        title={selectedTask ? selectedTask.title : ''}
        subtitle={
          selectedTask
            ? `${L('Archived on', 'Archivée le', 'أُرشفت في')} ${formatDateShort(selectedTask.archivedAt)}`
            : undefined
        }
        avatarText={selectedTask ? extractInitials(selectedTask.title) : undefined}
        avatarColor={selectedTask ? computeInitialsColor(selectedTask.title) : undefined}
        statusLabel={selectedTask ? getStatusLabel(selectedTask.status) : undefined}
        holdToDelete={false}
        onClose={() => setSelectedTaskId(null)}
        onSelectItem={(task) => setSelectedTaskId(task.id)}
        renderBody={(task) => {
          const checklist = task.checklist || [];
          const comments = task.comments || [];
          const activity = task.activity || [];
          const doneChecklist = checklist.filter((c) => c.done).length;
          return (
            <div className="flex flex-col gap-[var(--s4,16px)]">
              <InspectorSection
                index={0}
                title={L('Summary', 'Résumé', 'ملخص')}
              >
                <div className="flex flex-col gap-[var(--s3,12px)]">
                  <InspectorCard>
                    <InspectorKeyValue
                      label={L('Status', 'Statut', 'الحالة')}
                      value={getStatusLabel(task.status)}
                      tone={task.status === 'cancelled' ? 'default' : 'ok'}
                    />
                    <InspectorKeyValue
                      label={L('Assignees', 'Équipe', 'الفريق')}
                      value={getAssigneeNames(task)}
                    />
                    {task.linkLabel && (
                      <InspectorKeyValue
                        label={L('Linked record', 'Élément lié', 'العنصر المرتبط')}
                        value={task.linkLabel}
                      />
                    )}
                    <InspectorKeyValue
                      label={L('Due date', 'Échéance', 'تاريخ الاستحقاق')}
                      value={formatDateShort(task.dueAt)}
                    />
                    <InspectorKeyValue
                      label={L('Completed', 'Terminée le', 'تاريخ الإنجاز')}
                      value={formatDateShort(task.completedAt)}
                    />
                    <InspectorKeyValue
                      label={L('Archived', 'Archivée le', 'تاريخ الأرشفة')}
                      value={formatDateShort(task.archivedAt)}
                      isLast={!task.description}
                    />
                    {task.description && (
                      <div className="pt-2.5 t-label leading-relaxed text-[var(--muted)] border-t border-[var(--line)]">
                        {task.description}
                      </div>
                    )}
                  </InspectorCard>

                  {!isReadOnlyAuditor && (
                    <InspectorWideButton
                      icon={<RotateCcw size={15} strokeWidth={2} aria-hidden="true" />}
                      label={L('Restore to Tasks', 'Restaurer dans les tâches', 'استعادة إلى المهام')}
                      onClick={() => handleRestoreTask(task)}
                    />
                  )}
                </div>
              </InspectorSection>

              {checklist.length > 0 && (
                <InspectorSection
                  index={1}
                  title={`${L('Checklist', 'Checklist', 'قائمة التحقق')} (${doneChecklist}/${checklist.length})`}
                >
                  <InspectorCard>
                    <div className="flex flex-col divide-y divide-[var(--line)]">
                      {checklist.map((item, idx) => (
                        <InspectorListItem
                          key={item.id}
                          isLast={idx === checklist.length - 1}
                          title={
                            <span className="inline-flex items-center gap-2">
                              {item.done ? (
                                <CheckCircle2 size={15} className="shrink-0 text-[var(--ok-fg)]" aria-hidden="true" />
                              ) : (
                                <Circle size={15} className="shrink-0 text-[var(--muted)]" aria-hidden="true" />
                              )}
                              <span>{item.label}</span>
                            </span>
                          }
                        />
                      ))}
                    </div>
                  </InspectorCard>
                </InspectorSection>
              )}

              {comments.length > 0 && (
                <InspectorSection
                  index={2}
                  title={`${L('Comments', 'Commentaires', 'التعليقات')} (${comments.length})`}
                >
                  <InspectorCard>
                    <div className="flex flex-col divide-y divide-[var(--line)]">
                      {comments.map((comment) => {
                        const author =
                          comment.staffName ||
                          (comment.staffId ? staffById.get(comment.staffId) : undefined) ||
                          L('Team member', 'Membre', 'عضو الفريق');
                        return (
                          <div key={comment.id} className="py-2.5 first:pt-0 last:pb-0">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="t-cap font-medium text-[var(--ink)]">{author}</span>
                              <span className="t-small tabular-nums text-[var(--muted)]">
                                {formatDateShort(comment.createdAt)}
                              </span>
                            </div>
                            <p className="mt-1 t-label text-[var(--muted)] whitespace-pre-wrap">
                              {comment.body}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </InspectorCard>
                </InspectorSection>
              )}

              {activity.length > 0 && (
                <InspectorSection
                  index={3}
                  title={L('Activity Log', 'Journal d’activité', 'سجل النشاط')}
                >
                  <InspectorCard>
                    <div className="flex flex-col divide-y divide-[var(--line)]">
                      {activity.slice(0, 15).map((entry) => {
                        const actor =
                          entry.actorName ||
                          (entry.actorStaffId ? staffById.get(entry.actorStaffId) : undefined) ||
                          '';
                        return (
                          <div
                            key={entry.id}
                            className="flex items-baseline justify-between gap-2 py-2 first:pt-0 last:pb-0 t-cap"
                          >
                            <div className="min-w-0 truncate text-[var(--ink)]">
                              {formatEventType(entry.eventType)}
                              {actor ? (
                                <span className="text-[var(--muted)]"> · {actor}</span>
                              ) : null}
                            </div>
                            <span className="shrink-0 tabular-nums text-[var(--muted)]">
                              {formatDateShort(entry.createdAt)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </InspectorCard>
                </InspectorSection>
              )}
            </div>
          );
        }}
      />
    </div>
  );
};
