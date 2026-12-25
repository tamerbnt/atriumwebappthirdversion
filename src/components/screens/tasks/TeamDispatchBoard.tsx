import React, { useCallback, useMemo, useState } from 'react';
import {
  Check,
  GripVertical,
  Inbox,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AtriumTask, StaffMember, SupportedLanguage } from '../../../types';
import { toAlgiersDateString } from '../../../utils/categoryContextRegistry';

export interface TeamDispatchBoardProps {
  /** Tasks matching current search/status/priority/kind/assignee filters. */
  tasks: AtriumTask[];
  /** All non-deleted, non-archived tasks used for accurate team load counts. */
  allTasks: AtriumTask[];
  staffList: StaffMember[];
  assigneeFilter: string;
  onAssigneeFilterChange: (next: string) => void;
  selectedTaskIds: Set<string>;
  onToggleSelectTask: (taskId: string) => void;
  onAssignTasks: (taskIds: string[], targetStaffId: string | 'unassigned', mode: 'replace' | 'add') => void;
  onToggleDone: (task: AtriumTask) => void;
  onOpenTask: (taskId: string, openerEl?: HTMLElement | null) => void;
  emptyState?: React.ReactNode;
  isReadOnly: boolean;
  language: SupportedLanguage;
  openTaskId?: string | null;
}

const OVERLOAD_THRESHOLD = 6;

const getInitials = (name: string): string => {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return (name || '?').slice(0, 2).toUpperCase();
};

const formatDueShort = (
  dueAt: string | null | undefined,
  isDone: boolean,
  language: SupportedLanguage
): { label: string; tone: 'overdue' | 'today' | 'muted' } | null => {
  if (!dueAt) return null;
  const dueDate = new Date(dueAt);
  if (Number.isNaN(dueDate.getTime())) return null;
  const todayStr = toAlgiersDateString(new Date());
  const dueStr = toAlgiersDateString(dueDate);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = toAlgiersDateString(tomorrow);

  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const L = (en: string, fr: string, ar: string) => (isAr ? ar : isFr ? fr : en);

  if (dueStr === todayStr) {
    return {
      label: L('Today', "Aujourd'hui", 'اليوم'),
      tone: !isDone && dueDate.getTime() < Date.now() ? 'overdue' : 'today',
    };
  }
  if (dueStr === tomorrowStr) {
    return { label: L('Tomorrow', 'Demain', 'غداً'), tone: 'muted' };
  }
  const locale = isAr ? 'ar-DZ' : isFr ? 'fr-FR' : 'en-GB';
  const formatted = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(dueDate);
  return {
    label: formatted,
    tone: !isDone && dueDate.getTime() < Date.now() ? 'overdue' : 'muted',
  };
};

const AvatarCircle: React.FC<{
  member?: StaffMember;
  size?: 'sm' | 'md';
  fallbackLabel?: string;
}> = ({ member, size = 'md', fallbackLabel = '?' }) => {
  const dims = size === 'sm' ? 'w-6 h-6 text-[10px]' : 'w-7 h-7 text-[11px]';
  if (member?.avatarUrl) {
    return (
      <img
        src={member.avatarUrl}
        alt={member.fullName}
        className={`${dims} rounded-full object-cover shrink-0 ring-1 ring-[var(--bg)]`}
      />
    );
  }
  return (
    <span
      className={`${dims} rounded-full bg-[var(--hover)] text-[var(--ink)] font-semibold inline-flex items-center justify-center shrink-0 ring-1 ring-[var(--bg)]`}
      aria-hidden="true"
    >
      {member ? getInitials(member.fullName) : fallbackLabel}
    </span>
  );
};

export const TeamDispatchBoard: React.FC<TeamDispatchBoardProps> = ({
  tasks,
  allTasks,
  staffList,
  assigneeFilter,
  onAssigneeFilterChange,
  selectedTaskIds,
  onToggleSelectTask,
  onAssignTasks,
  onToggleDone,
  onOpenTask,
  emptyState,
  isReadOnly,
  language,
  openTaskId,
}) => {
  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const L = useCallback(
    (en: string, fr: string, ar: string) => (isAr ? ar : isFr ? fr : en),
    [isAr, isFr]
  );

  const [railQuery, setRailQuery] = useState('');
  const [draggedIds, setDraggedIds] = useState<string[]>([]);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [isAddModeHover, setIsAddModeHover] = useState(false);
  const [assignMenuTaskId, setAssignMenuTaskId] = useState<string | null>(null);

  const showTeamRail = staffList.length > 1;
  const staffById = useMemo(() => {
    const map = new Map<string, StaffMember>();
    for (const s of staffList) map.set(s.id, s);
    return map;
  }, [staffList]);

  // Compute accurate open + overdue counts per person from active workspace tasks
  const workload = useMemo(() => {
    const nowMs = Date.now();
    let totalOpen = 0;
    let unassignedOpen = 0;
    let unassignedOverdue = 0;
    const byStaff = new Map<string, { open: number; overdue: number }>();
    for (const s of staffList) byStaff.set(s.id, { open: 0, overdue: 0 });

    for (const task of allTasks) {
      if (task.deletedAt || task.archivedAt) continue;
      if (task.status === 'done' || task.status === 'cancelled') continue;
      totalOpen += 1;
      const isOverdue = Boolean(task.dueAt && new Date(task.dueAt).getTime() < nowMs);
      if (task.assignees.length === 0) {
        unassignedOpen += 1;
        if (isOverdue) unassignedOverdue += 1;
      } else {
        for (const a of task.assignees) {
          const entry = byStaff.get(a.staffId) ?? { open: 0, overdue: 0 };
          entry.open += 1;
          if (isOverdue) entry.overdue += 1;
          byStaff.set(a.staffId, entry);
        }
      }
    }
    return { totalOpen, unassignedOpen, unassignedOverdue, byStaff };
  }, [allTasks, staffList]);

  const visibleStaff = useMemo(() => {
    const q = railQuery.trim().toLowerCase();
    if (!q) return staffList;
    return staffList.filter((s) => s.fullName.toLowerCase().includes(q));
  }, [staffList, railQuery]);

  // Compute how many dragged open tasks would be newly added to a given drop target
  const previewDelta = useCallback(
    (targetId: string): number => {
      if (draggedIds.length === 0) return 0;
      let delta = 0;
      for (const id of draggedIds) {
        const task = allTasks.find((t) => t.id === id);
        if (!task || task.status === 'done' || task.status === 'cancelled') continue;
        if (targetId === 'unassigned') {
          if (task.assignees.length > 0) delta += 1;
        } else {
          if (!task.assignees.some((a) => a.staffId === targetId)) delta += 1;
        }
      }
      return delta;
    },
    [draggedIds, allTasks]
  );

  const handleDragStart = useCallback(
    (e: React.DragEvent<HTMLDivElement>, taskId: string) => {
      if (isReadOnly) {
        e.preventDefault();
        return;
      }
      const batch =
        selectedTaskIds.has(taskId) && selectedTaskIds.size > 1
          ? Array.from(selectedTaskIds)
          : [taskId];
      setDraggedIds(batch);
      setAssignMenuTaskId(null);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', batch.join(','));
    },
    [isReadOnly, selectedTaskIds]
  );

  const handleDragEnd = useCallback(() => {
    setDraggedIds([]);
    setDropTargetId(null);
    setIsAddModeHover(false);
  }, []);

  const handleTargetDragOver = useCallback(
    (e: React.DragEvent<HTMLElement>, targetId: string) => {
      if (isReadOnly || draggedIds.length === 0) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = e.shiftKey || e.altKey ? 'copy' : 'move';
      if (dropTargetId !== targetId) setDropTargetId(targetId);
      const wantAdd = targetId !== 'unassigned' && (e.shiftKey || e.altKey);
      if (isAddModeHover !== wantAdd) setIsAddModeHover(wantAdd);
    },
    [isReadOnly, draggedIds.length, dropTargetId, isAddModeHover]
  );

  const handleTargetDrop = useCallback(
    (e: React.DragEvent<HTMLElement>, targetId: string) => {
      e.preventDefault();
      if (isReadOnly) return;
      const raw = e.dataTransfer.getData('text/plain');
      const ids = draggedIds.length > 0 ? draggedIds : raw ? raw.split(',').filter(Boolean) : [];
      if (ids.length > 0) {
        const mode: 'replace' | 'add' =
          targetId !== 'unassigned' && (e.shiftKey || e.altKey) ? 'add' : 'replace';
        onAssignTasks(ids, targetId, mode);
      }
      setDraggedIds([]);
      setDropTargetId(null);
      setIsAddModeHover(false);
    },
    [isReadOnly, draggedIds, onAssignTasks]
  );

  const isDragging = draggedIds.length > 0;

  const renderCountLabel = (count: number, targetId: string, isAlert: boolean) => {
    const isHovered = isDragging && dropTargetId === targetId;
    const delta = isHovered ? previewDelta(targetId) : 0;
    const toneClass = isAlert ? 'text-[var(--warn-fg)] font-semibold' : 'text-[var(--muted)]';

    if (isHovered && delta > 0) {
      return (
        <span className="text-[12px] font-semibold tabular-nums text-[var(--ink)] shrink-0">
          {count} → {count + delta}
        </span>
      );
    }
    return (
      <span className={`text-[12.5px] tabular-nums shrink-0 ${toneClass}`}>
        {count}
      </span>
    );
  };

  return (
    <div
      className={
        showTeamRail
          ? 'flex flex-col gap-5 lg:grid lg:grid-cols-[248px_minmax(0,1fr)] lg:gap-8 items-start'
          : 'flex flex-col'
      }
    >
      {/* Mobile / Tablet horizontal teammate filter strip */}
      {showTeamRail && (
        <div
          className="flex lg:hidden items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="tablist"
          aria-label={L('Filter by team member', 'Filtrer par membre', 'تصفية حسب العضو')}
        >
          <button
            type="button"
            role="tab"
            aria-selected={assigneeFilter === 'All'}
            onClick={() => onAssigneeFilterChange('All')}
            className={`shrink-0 inline-flex items-center gap-2 h-9 px-3.5 rounded-full text-[13px] transition-colors cursor-pointer ${
              assigneeFilter === 'All'
                ? 'bg-[var(--ink)] text-[var(--bg)] font-semibold'
                : 'bg-[var(--hover)] text-[var(--ink)] font-medium'
            }`}
          >
            <span>{L('Everyone', 'Tous', 'الكل')}</span>
            <span className="tabular-nums opacity-75 text-[12px]">{workload.totalOpen}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={assigneeFilter === 'unassigned'}
            onClick={() => onAssigneeFilterChange('unassigned')}
            className={`shrink-0 inline-flex items-center gap-2 h-9 px-3.5 rounded-full text-[13px] transition-colors cursor-pointer ${
              assigneeFilter === 'unassigned'
                ? 'bg-[var(--ink)] text-[var(--bg)] font-semibold'
                : 'bg-[var(--hover)] text-[var(--ink)] font-medium'
            }`}
          >
            <span>{L('Unassigned', 'Non assigné', 'غير معيّن')}</span>
            <span
              className={`tabular-nums text-[12px] ${
                assigneeFilter !== 'unassigned' && workload.unassignedOverdue > 0
                  ? 'text-[var(--warn-fg)] font-semibold'
                  : 'opacity-75'
              }`}
            >
              {workload.unassignedOpen}
            </span>
          </button>

          {staffList.map((member) => {
            const st = workload.byStaff.get(member.id) ?? { open: 0, overdue: 0 };
            const selected = assigneeFilter === member.id;
            const alert = st.overdue > 0 || st.open >= OVERLOAD_THRESHOLD;
            return (
              <button
                key={member.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onAssigneeFilterChange(member.id)}
                className={`shrink-0 inline-flex items-center gap-2 h-9 ps-1.5 pe-3.5 rounded-full text-[13px] transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[var(--ink)] text-[var(--bg)] font-semibold'
                    : 'bg-[var(--hover)] text-[var(--ink)] font-medium'
                }`}
              >
                <AvatarCircle member={member} size="sm" />
                <span className="max-w-[120px] truncate">{member.fullName.split(' ')[0]}</span>
                <span
                  className={`tabular-nums text-[12px] ${
                    !selected && alert ? 'text-[var(--warn-fg)] font-semibold' : 'opacity-75'
                  }`}
                >
                  {st.open}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Desktop calm start-side Team Rail (filter + drop target) */}
      {showTeamRail && (
        <aside
          className="hidden lg:flex flex-col gap-1 lg:sticky lg:top-6 lg:border-e lg:border-[var(--line)] lg:pe-6 w-full"
          aria-label={L('Team members', 'Membres de l’équipe', 'أعضاء الفريق')}
        >
          {staffList.length > 8 && (
            <div className="relative mb-2">
              <Search
                size={14}
                strokeWidth={1.8}
                aria-hidden="true"
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              />
              <input
                type="text"
                value={railQuery}
                onChange={(e) => setRailQuery(e.target.value)}
                placeholder={L('Find person...', 'Trouver...', 'بحث عن عضو...')}
                className="w-full h-9 ps-8 pe-7 rounded-[10px] bg-[var(--hover)]/60 text-[13px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:ring-1 focus:ring-[var(--ink)]/20"
              />
              {railQuery && (
                <button
                  type="button"
                  onClick={() => setRailQuery('')}
                  aria-label={L('Clear search', 'Effacer', 'مسح')}
                  className="absolute end-2 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  <X size={13} strokeWidth={2} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {/* Everyone */}
          <button
            type="button"
            onClick={() => onAssigneeFilterChange('All')}
            className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-[10px] text-start transition-colors cursor-pointer ${
              assigneeFilter === 'All'
                ? 'bg-[var(--hover)] text-[var(--ink)] font-semibold'
                : 'text-[var(--ink)]/85 hover:bg-[var(--hover)]/60 font-medium'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-full bg-[var(--hover)] text-[var(--ink)] inline-flex items-center justify-center shrink-0">
                <Users size={14} strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span className="text-[13.5px] truncate">{L('Everyone', 'Tous', 'الكل')}</span>
            </span>
            <span className="text-[12.5px] tabular-nums text-[var(--muted)] shrink-0">
              {workload.totalOpen}
            </span>
          </button>

          {/* Unassigned (drop target -> move back to team pool) */}
          <button
            type="button"
            onClick={() => onAssigneeFilterChange('unassigned')}
            onDragOver={(e) => handleTargetDragOver(e, 'unassigned')}
            onDragLeave={() => {
              if (dropTargetId === 'unassigned') setDropTargetId(null);
            }}
            onDrop={(e) => handleTargetDrop(e, 'unassigned')}
            data-drop-target="unassigned"
            className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-[10px] text-start transition-all duration-150 cursor-pointer ${
              isDragging && dropTargetId === 'unassigned'
                ? 'bg-[var(--hover)] ring-1 ring-[var(--ink)]/25 text-[var(--ink)] font-semibold scale-[1.01]'
                : assigneeFilter === 'unassigned'
                ? 'bg-[var(--hover)] text-[var(--ink)] font-semibold'
                : 'text-[var(--ink)]/85 hover:bg-[var(--hover)]/60 font-medium'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-full bg-[var(--hover)] text-[var(--muted)] inline-flex items-center justify-center shrink-0">
                <Inbox size={14} strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span className="text-[13.5px] truncate">
                {L('Unassigned', 'Non assigné', 'غير معيّن')}
              </span>
            </span>
            {renderCountLabel(
              workload.unassignedOpen,
              'unassigned',
              workload.unassignedOverdue > 0
            )}
          </button>

          {/* Quiet section heading */}
          <div className="mt-4 mb-1 px-2.5 flex items-center justify-between">
            <span className="text-[12px] font-medium text-[var(--muted)]">
              {L('Team', 'Équipe', 'الفريق')}
            </span>
            {!isReadOnly && (
              <span className="text-[11px] text-[var(--muted)]/80">
                {isDragging
                  ? isAddModeHover
                    ? L('Add co-owner', 'Co-assigner', 'إضافة شريك')
                    : L('Drop to assign', 'Déposer ici', 'أفلت للتعيين')
                  : null}
              </span>
            )}
          </div>

          {/* Teammate rows */}
          <div className="flex flex-col gap-0.5 max-h-[calc(100vh-280px)] overflow-y-auto [scrollbar-width:thin]">
            {visibleStaff.map((member) => {
              const st = workload.byStaff.get(member.id) ?? { open: 0, overdue: 0 };
              const selected = assigneeFilter === member.id;
              const isAlert = st.overdue > 0 || st.open >= OVERLOAD_THRESHOLD;
              const isHovered = isDragging && dropTargetId === member.id;
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => onAssigneeFilterChange(member.id)}
                  onDragOver={(e) => handleTargetDragOver(e, member.id)}
                  onDragLeave={() => {
                    if (dropTargetId === member.id) {
                      setDropTargetId(null);
                      setIsAddModeHover(false);
                    }
                  }}
                  onDrop={(e) => handleTargetDrop(e, member.id)}
                  data-drop-target={member.id}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-[10px] text-start transition-all duration-150 cursor-pointer ${
                    isHovered
                      ? 'bg-[var(--hover)] ring-1 ring-[var(--ink)]/25 text-[var(--ink)] font-semibold scale-[1.01]'
                      : selected
                      ? 'bg-[var(--hover)] text-[var(--ink)] font-semibold'
                      : 'text-[var(--ink)]/85 hover:bg-[var(--hover)]/60 font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <AvatarCircle member={member} size="md" />
                    <span className="text-[13.5px] truncate">{member.fullName}</span>
                  </span>
                  {renderCountLabel(st.open, member.id, isAlert)}
                </button>
              );
            })}
            {visibleStaff.length === 0 && (
              <p className="px-2.5 py-3 text-[12.5px] text-[var(--muted)]">
                {L('No matching teammate', 'Aucun membre trouvé', 'لا يوجد عضو مطابق')}
              </p>
            )}
          </div>
        </aside>
      )}

      {/* Right (end) Open-Canvas Task List */}
      <div className="w-full min-w-0 flex flex-col">
        {tasks.length === 0 ? (
          emptyState ?? null
        ) : (
          <div
            className="flex flex-col divide-y divide-[var(--line)]"
            role="list"
            aria-label={L('Team tasks', 'Tâches de l’équipe', 'مهام الفريق')}
          >
            {tasks.map((task) => {
              const isDone = task.status === 'done';
              const isSelected = selectedTaskIds.has(task.id);
              const isOpen = openTaskId === task.id;
              const isBeingDragged = draggedIds.includes(task.id);
              const due = formatDueShort(task.dueAt, isDone, language);
              const assignedMembers = task.assignees
                .map((a) => staffById.get(a.staffId))
                .filter((m): m is StaffMember => Boolean(m));
              const isAssignOpen = assignMenuTaskId === task.id;
              const priorityDotClass =
                task.priority === 'urgent'
                  ? 'bg-[var(--danger-fg)]'
                  : task.priority === 'high'
                  ? 'bg-[var(--warn-fg)]'
                  : '';

              return (
                <div
                  key={task.id}
                  role="listitem"
                  draggable={!isReadOnly && showTeamRail}
                  onDragStart={(e) => handleDragStart(e, task.id)}
                  onDragEnd={handleDragEnd}
                  data-task-id={task.id}
                  className={`group relative flex items-center gap-3 py-3 px-2 -mx-2 rounded-[12px] transition-all duration-150 ${
                    isBeingDragged
                      ? 'opacity-40 scale-[0.99]'
                      : isOpen
                      ? 'bg-[var(--hover)]'
                      : isSelected
                      ? 'bg-[var(--hover)]/75'
                      : 'hover:bg-[var(--hover)]/50'
                  } ${!isReadOnly && showTeamRail ? 'cursor-grab active:cursor-grabbing' : ''}`}
                >
                  {/* Hover-revealed subtle drag handle (desktop only) */}
                  {!isReadOnly && showTeamRail && (
                    <span
                      aria-hidden="true"
                      className="hidden lg:inline-flex items-center justify-center w-4 -ms-1 text-[var(--muted)]/60 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                    >
                      <GripVertical size={14} strokeWidth={1.8} />
                    </span>
                  )}

                  {/* Multi-select checkbox (visible when hovered, selected, or touch) */}
                  {!isReadOnly && (
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggleSelectTask(task.id)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={L(`Select ${task.title}`, `Sélectionner ${task.title}`, `تحديد ${task.title}`)}
                      className={`w-4 h-4 rounded accent-[var(--ink)] cursor-pointer shrink-0 transition-opacity ${
                        isSelected || selectedTaskIds.size > 0
                          ? 'opacity-100'
                          : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                      }`}
                    />
                  )}

                  {/* Completion toggle circle */}
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleDone(task);
                    }}
                    aria-label={
                      isDone
                        ? L('Reopen task', 'Réouvrir la tâche', 'إعادة فتح المهمة')
                        : L('Mark done', 'Marquer comme terminée', 'تحديد كمنجزة')
                    }
                    className={`w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-default ${
                      isDone
                        ? 'bg-[var(--ink)] text-[var(--bg)] border border-[var(--ink)]'
                        : 'border border-[var(--muted)]/55 hover:border-[var(--ink)] bg-transparent'
                    }`}
                  >
                    {isDone && <Check size={12} strokeWidth={2.5} aria-hidden="true" />}
                  </button>

                  {/* Task title button (opens slide-over inspector) */}
                  <button
                    type="button"
                    onClick={(e) => onOpenTask(task.id, e.currentTarget)}
                    className="flex-1 min-w-0 text-start cursor-pointer focus:outline-none"
                  >
                    <span
                      className={`block text-[14.5px] leading-[1.35] truncate ${
                        isDone
                          ? 'line-through text-[var(--muted)] font-normal'
                          : 'text-[var(--ink)] font-medium'
                      }`}
                    >
                      {task.title}
                    </span>
                  </button>

                  {/* Quiet trailing metadata */}
                  <div className="flex items-center gap-3 shrink-0">
                    {priorityDotClass && !isDone && (
                      <span
                        className={`w-2 h-2 rounded-full ${priorityDotClass} shrink-0`}
                        title={
                          task.priority === 'urgent'
                            ? L('Urgent', 'Urgent', 'عاجل')
                            : L('High priority', 'Haute priorité', 'أولوية عالية')
                        }
                        aria-label={task.priority}
                      />
                    )}

                    {due && (
                      <span
                        className={`text-[12.5px] tabular-nums whitespace-nowrap hidden sm:inline ${
                          due.tone === 'overdue'
                            ? 'text-[var(--danger-fg)] font-medium'
                            : due.tone === 'today'
                            ? 'text-[var(--ink)] font-medium'
                            : 'text-[var(--muted)]'
                        }`}
                      >
                        {due.label}
                      </span>
                    )}

                    {/* Assignee avatars + tap/keyboard assign menu (full parity for mobile & keyboard) */}
                    <div className="relative shrink-0">
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onClick={(e) => {
                          e.stopPropagation();
                          setAssignMenuTaskId((prev) => (prev === task.id ? null : task.id));
                        }}
                        aria-label={L('Assign task', 'Assigner la tâche', 'تعيين المهمة')}
                        aria-expanded={isAssignOpen}
                        className="inline-flex items-center -space-x-1.5 rtl:space-x-reverse rounded-full p-0.5 hover:bg-[var(--hover)] transition-colors cursor-pointer disabled:cursor-default"
                      >
                        {assignedMembers.length > 0 ? (
                          <>
                            {assignedMembers.slice(0, 2).map((m) => (
                              <AvatarCircle key={m.id} member={m} size="sm" />
                            ))}
                            {assignedMembers.length > 2 && (
                              <span className="w-6 h-6 rounded-full bg-[var(--hover)] text-[var(--muted)] text-[10px] font-semibold inline-flex items-center justify-center ring-1 ring-[var(--bg)] tabular-nums">
                                +{assignedMembers.length - 2}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="w-6 h-6 rounded-full border border-dashed border-[var(--muted)]/50 text-[var(--muted)] inline-flex items-center justify-center hover:border-[var(--ink)] hover:text-[var(--ink)] transition-colors">
                            <UserPlus size={12} strokeWidth={1.9} aria-hidden="true" />
                          </span>
                        )}
                      </button>

                      {isAssignOpen && (
                        <>
                          <div
                            className="fixed inset-0 z-30"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAssignMenuTaskId(null);
                            }}
                          />
                          <div
                            role="menu"
                            onClick={(e) => e.stopPropagation()}
                            className="absolute end-0 top-full mt-1.5 z-40 w-[220px] max-h-[260px] overflow-y-auto rounded-[16px] bg-[var(--atr-pop)] border border-[var(--line)] shadow-[0_14px_38px_rgba(15,15,20,0.16)] p-1.5 flex flex-col gap-0.5"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                onAssignTasks([task.id], 'unassigned', 'replace');
                                setAssignMenuTaskId(null);
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] text-start text-[13px] hover:bg-[var(--hover)] cursor-pointer ${
                                task.assignees.length === 0
                                  ? 'text-[var(--ink)] font-semibold'
                                  : 'text-[var(--muted)] font-medium'
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                <Inbox size={14} strokeWidth={1.8} aria-hidden="true" />
                                {L('Unassigned', 'Non assigné', 'غير معيّن')}
                              </span>
                              {task.assignees.length === 0 && <Check size={14} strokeWidth={2.2} />}
                            </button>

                            <div className="my-1 h-px bg-[var(--line)]" />

                            {staffList.map((member) => {
                              const isAssigned = task.assignees.some((a) => a.staffId === member.id);
                              return (
                                <button
                                  key={member.id}
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    onAssignTasks([task.id], member.id, 'replace');
                                    setAssignMenuTaskId(null);
                                  }}
                                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[10px] text-start text-[13px] hover:bg-[var(--hover)] cursor-pointer ${
                                    isAssigned
                                      ? 'text-[var(--ink)] font-semibold'
                                      : 'text-[var(--ink)]/85 font-medium'
                                  }`}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <AvatarCircle member={member} size="sm" />
                                    <span className="truncate">{member.fullName}</span>
                                  </span>
                                  {isAssigned && <Check size={14} strokeWidth={2.2} className="shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
