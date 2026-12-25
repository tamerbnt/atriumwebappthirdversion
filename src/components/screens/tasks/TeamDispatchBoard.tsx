import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  Flag,
  GripVertical,
  Inbox,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type {
  AtriumTask,
  StaffMember,
  SupportedLanguage,
  TaskPriority,
} from '../../../types';
import { toAlgiersDateString } from '../../../utils/categoryContextRegistry';

export type DispatchViewMode = 'active' | 'unassigned' | 'done';

export interface QuickCreatePayload {
  title: string;
  assignToStaffId: string | null;
  dueToday: boolean;
  priority: TaskPriority;
}

export interface TeamDispatchBoardProps {
  /** Tasks matching the current dispatch view + search/advanced/assignee filters. */
  tasks: AtriumTask[];
  /** All non-deleted, non-archived tasks used for accurate team load & completion rings. */
  allTasks: AtriumTask[];
  staffList: StaffMember[];
  assigneeFilter: string;
  onAssigneeFilterChange: (next: string) => void;
  dispatchView: DispatchViewMode;
  onOpenStaff: (staffId: string, openerEl?: HTMLElement | null) => void;
  openStaffId?: string | null;
  selectedTaskIds: Set<string>;
  onToggleSelectTask: (taskId: string) => void;
  onAssignTasks: (
    taskIds: string[],
    targetStaffId: string | 'unassigned',
    mode: 'replace' | 'add'
  ) => void;
  onQuickCreateTask?: (payload: QuickCreatePayload) => void;
  onToggleDone: (task: AtriumTask) => void;
  onOpenTask: (taskId: string, openerEl?: HTMLElement | null) => void;
  emptyState?: React.ReactNode;
  isReadOnly: boolean;
  language: SupportedLanguage;
  openTaskId?: string | null;
}

const OVERLOAD_THRESHOLD = 6;
const SPLIT_STORAGE_KEY = 'atrium_tasks_split_pct_v1';
const DEFAULT_SPLIT_PCT = 50;
const MIN_SPLIT_PCT = 22;
const MAX_SPLIT_PCT = 72;

const readStoredSplitPct = (): number => {
  if (typeof window === 'undefined') return DEFAULT_SPLIT_PCT;
  try {
    const raw = window.localStorage.getItem(SPLIT_STORAGE_KEY);
    if (!raw) return DEFAULT_SPLIT_PCT;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_SPLIT_PCT;
    return Math.min(MAX_SPLIT_PCT, Math.max(MIN_SPLIT_PCT, parsed));
  } catch {
    return DEFAULT_SPLIT_PCT;
  }
};

const getInitials = (name: string): string => {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return (name || '?').slice(0, 2).toUpperCase();
};

const formatRoleSubtitle = (member: StaffMember): string => {
  if (member.customJobTitle?.trim()) return member.customJobTitle.trim();
  const raw = member.roleKey || member.role || '';
  if (!raw) return '';
  return raw
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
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
  const formatted = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(
    dueDate
  );
  return {
    label: formatted,
    tone: !isDone && dueDate.getTime() < Date.now() ? 'overdue' : 'muted',
  };
};

const isTaskOverdue = (task: AtriumTask, nowMs: number): boolean =>
  Boolean(
    task.dueAt &&
      task.status !== 'done' &&
      task.status !== 'cancelled' &&
      new Date(task.dueAt).getTime() < nowMs
  );

/** Compact avatar with optional whisper-thin completion ring (Apple-inspired). */
const AvatarWithRing: React.FC<{
  member?: StaffMember;
  size?: 'sm' | 'lg';
  progress?: number | null; // 0..1
  ringTone?: 'ink' | 'ok' | 'warn';
  fallbackLabel?: string;
}> = ({ member, size = 'sm', progress = null, ringTone = 'ink', fallbackLabel = '?' }) => {
  if (size === 'sm') {
    if (member?.avatarUrl) {
      return (
        <img
          src={member.avatarUrl}
          alt={member.fullName}
          className="w-6 h-6 rounded-full object-cover shrink-0 ring-1 ring-[var(--panel)]"
        />
      );
    }
    return (
      <span
        className="w-6 h-6 rounded-full bg-[var(--hover)] text-[var(--ink)] text-[10px] font-semibold inline-flex items-center justify-center shrink-0 ring-1 ring-[var(--panel)]"
        aria-hidden="true"
      >
        {member ? getInitials(member.fullName) : fallbackLabel}
      </span>
    );
  }

  // Large 40px avatar wrapped in a 46px thin SVG progress ring
  const radius = 21;
  const circumference = 2 * Math.PI * radius;
  const clamped = progress === null ? 0 : Math.max(0, Math.min(1, progress));
  const strokeOffset = circumference * (1 - clamped);
  const strokeColor =
    ringTone === 'ok'
      ? 'var(--ok-fg)'
      : ringTone === 'warn'
      ? 'var(--warn-fg)'
      : 'var(--ink)';

  return (
    <span className="relative inline-flex items-center justify-center w-[46px] h-[46px] shrink-0">
      <svg
        width={46}
        height={46}
        viewBox="0 0 46 46"
        className="absolute inset-0 -rotate-90 pointer-events-none"
        aria-hidden="true"
      >
        <circle
          cx={23}
          cy={23}
          r={radius}
          fill="none"
          stroke="var(--line)"
          strokeWidth={2}
          strokeOpacity={1}
        />
        {progress !== null && clamped > 0 && (
          <circle
            cx={23}
            cy={23}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={2}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeOffset}
            className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
          />
        )}
      </svg>
      {member?.avatarUrl ? (
        <img
          src={member.avatarUrl}
          alt={member.fullName}
          className="w-9 h-9 rounded-full object-cover"
        />
      ) : (
        <span
          className="w-9 h-9 rounded-full bg-[var(--hover)] text-[var(--ink)] text-[12px] font-semibold inline-flex items-center justify-center"
          aria-hidden="true"
        >
          {member ? getInitials(member.fullName) : fallbackLabel}
        </span>
      )}
    </span>
  );
};

/** Calm Apple-inspired state ring (communicates real workflow state at a glance). */
const TaskStateRing: React.FC<{
  status: AtriumTask['status'];
  isOverdue: boolean;
}> = ({ status, isOverdue }) => {
  if (status === 'done') {
    return (
      <span className="w-5 h-5 rounded-full bg-[var(--ink)] text-[var(--panel)] inline-flex items-center justify-center transition-colors">
        <Check size={11.5} strokeWidth={2.75} aria-hidden="true" />
      </span>
    );
  }
  if (status === 'in_progress') {
    return (
      <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
        <circle
          cx={10}
          cy={10}
          r={8}
          fill="none"
          stroke="var(--muted)"
          strokeOpacity={0.35}
          strokeWidth={1.6}
        />
        <path
          d="M 10 2 A 8 8 0 0 1 18 10"
          fill="none"
          stroke="var(--ink)"
          strokeWidth={1.9}
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (status === 'in_review' || status === 'waiting_external') {
    return (
      <span className="w-5 h-5 rounded-full border-[1.6px] border-[var(--warn-fg)]/70 inline-flex items-center justify-center">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--warn-fg)]" aria-hidden="true" />
      </span>
    );
  }
  if (status === 'blocked') {
    return (
      <span className="w-5 h-5 rounded-full border-[1.6px] border-[var(--danger-fg)]/75 inline-flex items-center justify-center">
        <span className="w-2 h-[1.6px] rounded-full bg-[var(--danger-fg)]" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span
      className={`w-5 h-5 rounded-full border-[1.5px] transition-colors inline-flex items-center justify-center ${
        isOverdue
          ? 'border-[var(--danger-fg)]/65 hover:border-[var(--danger-fg)]'
          : 'border-[var(--muted)]/45 hover:border-[var(--ink)]'
      }`}
    />
  );
};

export const TeamDispatchBoard: React.FC<TeamDispatchBoardProps> = ({
  tasks,
  allTasks,
  staffList,
  assigneeFilter,
  onAssigneeFilterChange,
  dispatchView,
  onOpenStaff,
  openStaffId,
  selectedTaskIds,
  onToggleSelectTask,
  onAssignTasks,
  onQuickCreateTask,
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
  const [justDroppedId, setJustDroppedId] = useState<string | null>(null);
  const dropFlashTimerRef = useRef<number | null>(null);
  const dragGhostRef = useRef<HTMLDivElement | null>(null);

  // Calm inline quick-prepare input state
  const [quickTitle, setQuickTitle] = useState('');
  const [quickFocused, setQuickFocused] = useState(false);
  const [quickDueToday, setQuickDueToday] = useState(false);
  const [quickHighPriority, setQuickHighPriority] = useState(false);
  const quickInputRef = useRef<HTMLInputElement | null>(null);

  // Adjustable two-column split (defaults to equal 50 / 50, persists per user)
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const [splitPct, setSplitPct] = useState<number>(() => readStoredSplitPct());
  const [isResizingSplit, setIsResizingSplit] = useState(false);

  const persistSplitPct = useCallback((next: number) => {
    try {
      window.localStorage.setItem(SPLIT_STORAGE_KEY, String(Math.round(next * 10) / 10));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleSplitterPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const container = splitContainerRef.current;
      if (!container) return;
      e.preventDefault();
      const startX = e.clientX;
      const startPct = splitPct;
      const totalWidth = Math.max(container.getBoundingClientRect().width, 1);
      setIsResizingSplit(true);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      let latestPct = startPct;
      const onMove = (ev: PointerEvent) => {
        const dx = isAr ? startX - ev.clientX : ev.clientX - startX;
        const nextPct = Math.min(
          MAX_SPLIT_PCT,
          Math.max(MIN_SPLIT_PCT, startPct + (dx / totalWidth) * 100)
        );
        latestPct = nextPct;
        setSplitPct(nextPct);
      };
      const onUp = () => {
        setIsResizingSplit(false);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        persistSplitPct(latestPct);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [splitPct, isAr, persistSplitPct]
  );

  const handleSplitterReset = useCallback(() => {
    setSplitPct(DEFAULT_SPLIT_PCT);
    persistSplitPct(DEFAULT_SPLIT_PCT);
  }, [persistSplitPct]);

  const handleSplitterKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 8 : 4;
      let next: number | null = null;
      if (e.key === 'ArrowLeft') {
        next = splitPct + (isAr ? step : -step);
      } else if (e.key === 'ArrowRight') {
        next = splitPct + (isAr ? -step : step);
      } else if (e.key === 'Home') {
        next = MIN_SPLIT_PCT;
      } else if (e.key === 'End') {
        next = MAX_SPLIT_PCT;
      } else if (e.key === 'Enter' || e.key === 'r' || e.key === 'R') {
        next = DEFAULT_SPLIT_PCT;
      }
      if (next !== null) {
        e.preventDefault();
        const clamped = Math.min(MAX_SPLIT_PCT, Math.max(MIN_SPLIT_PCT, next));
        setSplitPct(clamped);
        persistSplitPct(clamped);
      }
    },
    [splitPct, isAr, persistSplitPct]
  );

  const showTeamRail = staffList.length > 0;
  const staffById = useMemo(() => {
    const map = new Map<string, StaffMember>();
    for (const s of staffList) map.set(s.id, s);
    return map;
  }, [staffList]);

  const selectedMember =
    assigneeFilter !== 'All' && assigneeFilter !== 'unassigned'
      ? staffById.get(assigneeFilter) ?? null
      : null;

  // Accurate per-teammate workload + completion ratio
  const workload = useMemo(() => {
    const nowMs = Date.now();
    const byStaff = new Map<
      string,
      { open: number; done: number; overdue: number; blocked: number }
    >();
    for (const s of staffList) {
      byStaff.set(s.id, { open: 0, done: 0, overdue: 0, blocked: 0 });
    }

    for (const task of allTasks) {
      if (task.deletedAt || task.archivedAt || task.status === 'cancelled') continue;
      const done = task.status === 'done';
      const overdue = !done && isTaskOverdue(task, nowMs);
      const blocked = task.status === 'blocked';
      for (const a of task.assignees) {
        const entry = byStaff.get(a.staffId) ?? {
          open: 0,
          done: 0,
          overdue: 0,
          blocked: 0,
        };
        if (done) {
          entry.done += 1;
        } else {
          entry.open += 1;
          if (overdue) entry.overdue += 1;
          if (blocked) entry.blocked += 1;
        }
        byStaff.set(a.staffId, entry);
      }
    }
    return byStaff;
  }, [allTasks, staffList]);

  const visibleStaff = useMemo(() => {
    const q = railQuery.trim().toLowerCase();
    if (!q) return staffList;
    return staffList.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        formatRoleSubtitle(s).toLowerCase().includes(q)
    );
  }, [staffList, railQuery]);

  // Drag delta preview for any target card/segment
  const previewDelta = useCallback(
    (targetId: string): number => {
      if (draggedIds.length === 0) return 0;
      let delta = 0;
      for (const id of draggedIds) {
        const task = allTasks.find((t) => t.id === id);
        if (!task || task.status === 'cancelled') continue;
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

  useEffect(() => {
    return () => {
      if (dropFlashTimerRef.current) window.clearTimeout(dropFlashTimerRef.current);
      if (dragGhostRef.current && dragGhostRef.current.parentNode) {
        dragGhostRef.current.parentNode.removeChild(dragGhostRef.current);
      }
    };
  }, []);

  const clearDragGhost = useCallback(() => {
    if (dragGhostRef.current && dragGhostRef.current.parentNode) {
      dragGhostRef.current.parentNode.removeChild(dragGhostRef.current);
    }
    dragGhostRef.current = null;
  }, []);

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
      e.dataTransfer.effectAllowed = 'copyMove';
      e.dataTransfer.setData('text/plain', batch.join(','));

      // Custom compact Atrium drag pill so the dragged ghost never obscures the drop target card
      if (typeof document !== 'undefined' && typeof e.dataTransfer.setDragImage === 'function') {
        clearDragGhost();
        const taskObj = allTasks.find((t) => t.id === taskId);
        const label =
          batch.length > 1
            ? `${batch.length} ${L('tasks', 'tâches', 'مهام')}`
            : (taskObj?.title || L('Task', 'Tâche', 'مهمة'));
        const pill = document.createElement('div');
        pill.style.position = 'fixed';
        pill.style.top = '-9999px';
        pill.style.left = '-9999px';
        pill.style.zIndex = '9999';
        pill.style.pointerEvents = 'none';
        pill.style.display = 'inline-flex';
        pill.style.alignItems = 'center';
        pill.style.gap = '8px';
        pill.style.maxWidth = '260px';
        pill.style.padding = '8px 14px';
        pill.style.borderRadius = '999px';
        const cs = window.getComputedStyle(document.documentElement);
        pill.style.background = cs.getPropertyValue('--ink').trim() || '#141416';
        pill.style.color = cs.getPropertyValue('--panel').trim() || '#FBF8F5';
        pill.style.fontSize = '13px';
        pill.style.fontWeight = '600';
        pill.style.letterSpacing = '-0.01em';
        pill.style.boxShadow = '0 10px 28px rgba(15,15,20,0.24)';
        pill.style.whiteSpace = 'nowrap';
        pill.style.overflow = 'hidden';
        pill.style.textOverflow = 'ellipsis';
        pill.textContent = label.length > 34 ? label.slice(0, 33).trimEnd() + '…' : label;
        document.body.appendChild(pill);
        dragGhostRef.current = pill;
        try {
          e.dataTransfer.setDragImage(pill, Math.min(24, Math.round(pill.offsetWidth / 2)), 18);
        } catch {
          // fallback cleanly to default drag image
        }
        window.requestAnimationFrame(() => {
          clearDragGhost();
        });
      }
    },
    [isReadOnly, selectedTaskIds, allTasks, L, clearDragGhost]
  );

  const handleDragEnd = useCallback(() => {
    clearDragGhost();
    setDraggedIds([]);
    setDropTargetId(null);
    setIsAddModeHover(false);
  }, [clearDragGhost]);

  const handleTargetDragOver = useCallback(
    (e: React.DragEvent<HTMLElement>, targetId: string) => {
      if (isReadOnly || draggedIds.length === 0) return;
      e.preventDefault();
      const wantAdd = targetId !== 'unassigned' && (e.shiftKey || e.altKey);
      e.dataTransfer.dropEffect = wantAdd ? 'copy' : 'move';
      if (dropTargetId !== targetId) setDropTargetId(targetId);
      if (isAddModeHover !== wantAdd) setIsAddModeHover(wantAdd);
    },
    [isReadOnly, draggedIds.length, dropTargetId, isAddModeHover]
  );

  const handleTargetDrop = useCallback(
    (e: React.DragEvent<HTMLElement>, targetId: string) => {
      e.preventDefault();
      if (isReadOnly) return;
      const raw = e.dataTransfer.getData('text/plain');
      const ids =
        draggedIds.length > 0 ? draggedIds : raw ? raw.split(',').filter(Boolean) : [];
      if (ids.length > 0) {
        const mode: 'replace' | 'add' =
          targetId !== 'unassigned' && (e.shiftKey || e.altKey) ? 'add' : 'replace';
        onAssignTasks(ids, targetId, mode);
        if (dropFlashTimerRef.current) window.clearTimeout(dropFlashTimerRef.current);
        setJustDroppedId(targetId);
        dropFlashTimerRef.current = window.setTimeout(() => {
          setJustDroppedId((curr) => (curr === targetId ? null : curr));
        }, 550);
      }
      setDraggedIds([]);
      setDropTargetId(null);
      setIsAddModeHover(false);
    },
    [isReadOnly, draggedIds, onAssignTasks]
  );

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed || !onQuickCreateTask || isReadOnly) return;
    onQuickCreateTask({
      title: trimmed,
      assignToStaffId:
        dispatchView === 'unassigned' ? null : selectedMember ? selectedMember.id : null,
      dueToday: quickDueToday,
      priority: quickHighPriority ? 'high' : 'normal',
    });
    setQuickTitle('');
    setQuickDueToday(false);
    setQuickHighPriority(false);
    quickInputRef.current?.focus();
  };

  const isDragging = draggedIds.length > 0;
  const draggedHasAssigned = useMemo(() => {
    if (!isDragging) return false;
    return draggedIds.some((id) => {
      const t = allTasks.find((x) => x.id === id);
      return Boolean(t && t.assignees.length > 0);
    });
  }, [isDragging, draggedIds, allTasks]);

  // Quiet calm state groups inside Active view
  const groupedSections = useMemo(() => {
    if (dispatchView !== 'active') {
      return [{ id: 'flat', label: null as string | null, items: tasks }];
    }
    const nowMs = Date.now();
    const attention: AtriumTask[] = [];
    const inProgress: AtriumTask[] = [];
    const todo: AtriumTask[] = [];

    for (const t of tasks) {
      if (t.status === 'blocked' || isTaskOverdue(t, nowMs)) {
        attention.push(t);
      } else if (
        t.status === 'in_progress' ||
        t.status === 'in_review' ||
        t.status === 'waiting_external'
      ) {
        inProgress.push(t);
      } else {
        todo.push(t);
      }
    }

    const out: Array<{ id: string; label: string | null; items: AtriumTask[] }> = [];
    if (attention.length > 0) {
      out.push({
        id: 'attention',
        label: L('Needs attention', 'Attention requise', 'تحتاج متابعة'),
        items: attention,
      });
    }
    if (inProgress.length > 0) {
      out.push({
        id: 'in_progress',
        label: L('In progress', 'En cours', 'قيد التنفيذ'),
        items: inProgress,
      });
    }
    if (todo.length > 0) {
      out.push({
        id: 'todo',
        label: L('To do', 'À faire', 'للإنجاز'),
        items: todo,
      });
    }
    return out;
  }, [dispatchView, tasks, L]);

  const statusMetaText = useCallback(
    (task: AtriumTask): { label: string; tone: string } | null => {
      switch (task.status) {
        case 'in_progress':
          return {
            label: L('In progress', 'En cours', 'قيد التنفيذ'),
            tone: 'text-[var(--ink)]/75',
          };
        case 'in_review':
          return {
            label: L('In review', 'En revue', 'قيد المراجعة'),
            tone: 'text-[var(--warn-fg)]',
          };
        case 'waiting_external':
          return {
            label: L('Waiting', 'En attente', 'بالانتظار'),
            tone: 'text-[var(--warn-fg)]',
          };
        case 'blocked':
          return {
            label: task.blockedReason?.trim()
              ? `${L('Blocked', 'Bloquée', 'متوقفة')} · ${task.blockedReason.trim()}`
              : L('Blocked', 'Bloquée', 'متوقفة'),
            tone: 'text-[var(--danger-fg)]',
          };
        default:
          return null;
      }
    },
    [L]
  );

  const renderTeammateMetric = (
    memberId: string,
    stats: { open: number; done: number; overdue: number; blocked: number }
  ) => {
    const isHovered = isDragging && dropTargetId === memberId;
    const delta = isHovered ? previewDelta(memberId) : 0;
    const hasAlert = stats.overdue > 0 || stats.blocked > 0 || stats.open >= OVERLOAD_THRESHOLD;

    if (justDroppedId === memberId && !isDragging) {
      return (
        <span
          className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[color-mix(in_srgb,var(--ok-fg)_18%,transparent)] text-[var(--ok-fg)] shrink-0 transition-all duration-150"
          aria-label={L('Assigned', 'Assigné', 'معيّن')}
        >
          <Check size={14} strokeWidth={2.5} aria-hidden="true" />
        </span>
      );
    }
    if (isHovered) {
      const badgeLabel =
        delta > 0
          ? isAddModeHover
            ? `+${delta}`
            : `→ ${stats.open + delta}`
          : L('Assigned', 'Assigné', 'معيّن');
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[var(--brand-fill,var(--pri))] text-[var(--panel)] text-[11.5px] font-semibold tabular-nums shrink-0 transition-all duration-150">
          {badgeLabel}
        </span>
      );
    }
    if (stats.open === 0 && stats.done > 0) {
      return (
        <span
          className="inline-flex items-center justify-center w-5 h-5 rounded-full text-[var(--ok-fg)] shrink-0"
          title={L('All caught up', 'Tout est terminé', 'كل المهام منجزة')}
        >
          <Check size={14} strokeWidth={2.4} aria-hidden="true" />
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center gap-1.5 text-[12.5px] tabular-nums shrink-0 ${
          hasAlert ? 'text-[var(--warn-fg)] font-semibold' : 'text-[var(--muted)]'
        }`}
      >
        {hasAlert && (
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--warn-fg)] shrink-0" aria-hidden="true" />
        )}
        <span>{stats.open}</span>
      </span>
    );
  };

  const renderQuickAdd = (prominent: boolean) => {
    if (isReadOnly || !onQuickCreateTask || dispatchView === 'done') return null;
    const showExtras = prominent || quickFocused || quickTitle.trim().length > 0;
    return (
      <form
        onSubmit={handleQuickSubmit}
        className={`group flex flex-wrap items-center gap-2 rounded-[14px] transition-colors ${
          prominent
            ? 'bg-[var(--hover)]/65 px-3.5 py-2 mb-5 focus-within:bg-[var(--hover)] focus-within:ring-1 focus-within:ring-[var(--ink)]/15'
            : 'px-2 py-2.5 mt-2 hover:bg-[var(--hover)]/40 focus-within:bg-[var(--hover)]/65 focus-within:ring-1 focus-within:ring-[var(--ink)]/10'
        }`}
      >
        <Plus
          size={16}
          strokeWidth={1.9}
          aria-hidden="true"
          className="text-[var(--muted)] shrink-0"
        />
        <input
          ref={quickInputRef}
          type="text"
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          onFocus={() => setQuickFocused(true)}
          onBlur={() => setQuickFocused(false)}
          placeholder={
            prominent
              ? L(
                  'Prepare a task and press Enter, then drag to a teammate...',
                  'Préparez une tâche puis Entrée, et glissez-la sur un membre...',
                  'أضف مهمة ثم اضغط Enter واسحبها إلى عضو الفريق...'
                )
              : selectedMember
              ? L(
                  `Add a task for ${selectedMember.fullName.split(' ')[0]}...`,
                  `Ajouter une tâche pour ${selectedMember.fullName.split(' ')[0]}...`,
                  `إضافة مهمة لـ ${selectedMember.fullName.split(' ')[0]}...`
                )
              : L('Add a task...', 'Ajouter une tâche...', 'إضافة مهمة...')
          }
          className="flex-1 min-w-[160px] h-7 bg-transparent text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)]/85 focus:outline-none"
        />

        {showExtras && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setQuickDueToday((v) => !v)}
              title={L('Due today', "Pour aujourd'hui", 'مستحقة اليوم')}
              aria-label={L('Due today', "Pour aujourd'hui", 'مستحقة اليوم')}
              aria-pressed={quickDueToday}
              className={`h-7 px-2 rounded-full inline-flex items-center gap-1 text-[12px] transition-colors cursor-pointer ${
                quickDueToday
                  ? 'bg-[var(--ink)] text-[var(--panel)] font-medium'
                  : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--panel)]/70'
              }`}
            >
              <Calendar size={13} strokeWidth={1.8} aria-hidden="true" />
              <span className="hidden sm:inline">{L('Today', "Auj.", 'اليوم')}</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setQuickHighPriority((v) => !v)}
              title={L('High priority', 'Priorité haute', 'أولوية عالية')}
              aria-label={L('High priority', 'Priorité haute', 'أولوية عالية')}
              aria-pressed={quickHighPriority}
              className={`h-7 w-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                quickHighPriority
                  ? 'bg-[var(--warn-bg)] text-[var(--warn-fg)]'
                  : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--panel)]/70'
              }`}
            >
              <Flag size={13} strokeWidth={1.9} aria-hidden="true" />
            </button>
            {quickTitle.trim().length > 0 && (
              <button
                type="submit"
                className="h-7 px-3 rounded-full bg-[var(--ink)] text-[var(--panel)] text-[12px] font-medium cursor-pointer hover:opacity-90 transition-opacity"
              >
                {L('Add', 'Ajouter', 'إضافة')}
              </button>
            )}
          </div>
        )}
      </form>
    );
  };

  const renderTaskRow = (task: AtriumTask) => {
    const isDone = task.status === 'done';
    const isSelected = selectedTaskIds.has(task.id);
    const isOpen = openTaskId === task.id;
    const isBeingDragged = draggedIds.includes(task.id);
    const overdue = !isDone && isTaskOverdue(task, Date.now());
    const due = formatDueShort(task.dueAt, isDone, language);
    const stateMeta = statusMetaText(task);
    const totalChecks = task.checklist?.length ?? 0;
    const doneChecks =
      totalChecks > 0 ? task.checklist.filter((item) => item.done).length : 0;
    const checkPct = totalChecks > 0 ? Math.round((doneChecks / totalChecks) * 100) : 0;
    const showPriorityDot =
      !isDone && (task.priority === 'urgent' || task.priority === 'high');
    const hasMetaLine =
      Boolean(stateMeta) ||
      totalChecks > 0 ||
      task.kind === 'routine_checklist' ||
      Boolean(due);

    return (
      <div
        key={task.id}
        role="listitem"
        draggable={!isReadOnly && showTeamRail}
        onDragStart={(e) => handleDragStart(e, task.id)}
        onDragEnd={handleDragEnd}
        data-task-id={task.id}
        className={`group relative flex items-center gap-3.5 py-3.5 px-3 rounded-[14px] transition-all duration-150 ${
          isBeingDragged
            ? 'opacity-35 scale-[0.985]'
            : isOpen
            ? 'bg-[var(--hover)]'
            : isSelected
            ? 'bg-[var(--hover)]/75'
            : 'hover:bg-[var(--hover)]/50'
        } ${!isReadOnly && showTeamRail ? 'cursor-grab active:cursor-grabbing' : ''}`}
      >
        {/* Subtle hover-revealed grab handle */}
        {!isReadOnly && showTeamRail && (
          <span
            aria-hidden="true"
            className="hidden lg:inline-flex items-center justify-center w-3.5 -ms-1 text-[var(--muted)]/55 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
          >
            <GripVertical size={14} strokeWidth={1.8} />
          </span>
        )}

        {/* Quiet batch selection checkbox (shows on hover / when selecting) */}
        {!isReadOnly && (
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => onToggleSelectTask(task.id)}
            onClick={(e) => e.stopPropagation()}
            aria-label={L(
              `Select ${task.title}`,
              `Sélectionner ${task.title}`,
              `تحديد ${task.title}`
            )}
            className={`w-4 h-4 rounded accent-[var(--ink)] cursor-pointer shrink-0 transition-opacity ${
              isSelected || selectedTaskIds.size > 0
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
            }`}
          />
        )}

        {/* Circular workflow state ring */}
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
          className="inline-flex items-center justify-center shrink-0 rounded-full cursor-pointer disabled:cursor-default focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/25"
        >
          <TaskStateRing status={task.status} isOverdue={overdue} />
        </button>

        {/* Title + calm single metadata line */}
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

          {hasMetaLine && (
            <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-[var(--muted)] tabular-nums">
              {stateMeta && !isDone && (
                <span className={`truncate max-w-[220px] ${stateMeta.tone}`}>
                  {stateMeta.label}
                </span>
              )}

              {totalChecks > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-7 h-[3px] rounded-full bg-[var(--ink)]/12 overflow-hidden inline-flex"
                    aria-hidden="true"
                  >
                    <span
                      className="h-full rounded-full bg-[var(--ink)]/70 transition-[width] duration-200"
                      style={{ width: `${checkPct}%` }}
                    />
                  </span>
                  <span>
                    {doneChecks}/{totalChecks}
                  </span>
                </span>
              )}

              {task.kind === 'routine_checklist' && totalChecks === 0 && (
                <span>{L('Routine', 'Routine', 'روتين')}</span>
              )}

              {due && (
                <span
                  className={
                    due.tone === 'overdue'
                      ? 'text-[var(--danger-fg)] font-medium'
                      : due.tone === 'today'
                      ? 'text-[var(--ink)]/80 font-medium'
                      : ''
                  }
                >
                  {due.label}
                </span>
              )}
            </span>
          )}
        </button>

        {showPriorityDot && (
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              task.priority === 'urgent'
                ? 'bg-[var(--danger-fg)]'
                : 'bg-[var(--warn-fg)]'
            }`}
            title={
              task.priority === 'urgent'
                ? L('Urgent', 'Urgent', 'عاجل')
                : L('High priority', 'Haute priorité', 'أولوية عالية')
            }
            aria-label={task.priority}
          />
        )}
      </div>
    );
  };

  return (
    <div
      ref={splitContainerRef}
      className={
        showTeamRail
          ? 'flex flex-col gap-6 lg:flex-row lg:gap-0 items-stretch w-full lg:h-[calc(100dvh-230px)] lg:min-h-[420px] lg:overflow-hidden'
          : 'flex flex-col w-full lg:h-[calc(100dvh-230px)] lg:min-h-[420px] lg:overflow-hidden'
      }
    >
      {/* Mobile / Tablet horizontal teammate strip with completion rings */}
      {showTeamRail && (
        <div
          className="flex lg:hidden items-center gap-2.5 overflow-x-auto pb-1 px-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="tablist"
          aria-label={L('Filter by team member', 'Filtrer par membre', 'تصفية حسب العضو')}
        >
          {assigneeFilter !== 'All' && (
            <button
              type="button"
              onClick={() => onAssigneeFilterChange('All')}
              className="shrink-0 h-10 px-4 rounded-full text-[13px] transition-colors cursor-pointer bg-[var(--ink)] text-[var(--panel)] font-semibold inline-flex items-center gap-1.5"
            >
              <span>{L('All team', 'Tous', 'الكل')}</span>
              <X size={13} strokeWidth={2.2} aria-hidden="true" />
            </button>
          )}

          {staffList.map((member) => {
            const st = workload.get(member.id) ?? {
              open: 0,
              done: 0,
              overdue: 0,
              blocked: 0,
            };
            const isStaffOpen = openStaffId === member.id;
            const alert = st.overdue > 0 || st.blocked > 0 || st.open >= OVERLOAD_THRESHOLD;
            return (
              <button
                key={member.id}
                type="button"
                aria-pressed={isStaffOpen}
                onClick={(e) => onOpenStaff(member.id, e.currentTarget)}
                className={`shrink-0 inline-flex items-center gap-2 h-10 ps-1.5 pe-3.5 rounded-full text-[13px] transition-colors cursor-pointer ${
                  isStaffOpen
                    ? 'bg-[var(--ink)] text-[var(--panel)] font-semibold'
                    : 'bg-[var(--hover)] text-[var(--ink)] font-medium'
                }`}
              >
                <AvatarWithRing member={member} size="sm" />
                <span className="max-w-[110px] truncate">
                  {member.fullName.split(' ')[0]}
                </span>
                <span
                  className={`tabular-nums text-[12px] ${
                    !isStaffOpen && alert ? 'text-[var(--warn-fg)] font-semibold' : 'opacity-70'
                  }`}
                >
                  {st.open}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Desktop Left (start) Column — Calm Team Avatar Cards with Completion Rings */}
      {showTeamRail && (
        <aside
          style={{ width: `calc(${splitPct}% - 14px)` }}
          className={`hidden lg:flex flex-col gap-2 lg:h-full lg:min-h-0 min-w-[210px] shrink-0 ${
            isResizingSplit ? '' : 'transition-[width] duration-200 ease-out'
          }`}
          aria-label={L('Team members', 'Membres de l’équipe', 'أعضاء الفريق')}
        >
          {/* Quiet column header */}
          <div className="px-2 pb-1 flex items-center justify-between gap-2 min-h-[28px]">
            <span className="text-[12.5px] font-medium text-[var(--muted)]">
              {L('Team', 'Équipe', 'الفريق')}
            </span>
            {isDragging ? (
              <span className="text-[11.5px] text-[var(--ink)]/75">
                {isAddModeHover
                  ? L('Shift · Co-assign', 'Maj · Co-assigner', 'Shift · مشاركة')
                  : L('Drop on a card', 'Déposer sur une carte', 'أفلت على بطاقة')}
              </span>
            ) : selectedMember ? (
              <button
                type="button"
                onClick={() => onAssigneeFilterChange('All')}
                className="text-[12px] font-medium text-[var(--muted)] hover:text-[var(--ink)] transition-colors cursor-pointer"
              >
                {L('Show all', 'Voir tous', 'عرض الكل')}
              </button>
            ) : null}
          </div>

          {/* Contextual unassign slot — appears quietly ONLY while dragging an assigned task */}
          {isDragging && draggedHasAssigned && (
            <div
              onDragOver={(e) => handleTargetDragOver(e, 'unassigned')}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                if (dropTargetId === 'unassigned') setDropTargetId(null);
              }}
              onDrop={(e) => handleTargetDrop(e, 'unassigned')}
              data-drop-target="unassigned"
              className={`mx-1.5 mb-1 flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[14px] border border-dashed text-[12.5px] transition-all duration-150 ${
                dropTargetId === 'unassigned'
                  ? 'border-[var(--brand-fill,var(--pri))] bg-[color-mix(in_srgb,var(--brand-fill,var(--pri))_10%,var(--panel))] text-[var(--brand-text,var(--pri))] font-semibold'
                  : 'border-[var(--line)] bg-[var(--hover)]/35 text-[var(--muted)]'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Inbox size={14} strokeWidth={1.8} aria-hidden="true" />
                {L('Drop to unassign', 'Remettre en non assigné', 'إلغاء التعيين')}
              </span>
              {dropTargetId === 'unassigned' && (
                <span className="tabular-nums font-semibold">
                  +{previewDelta('unassigned')}
                </span>
              )}
            </div>
          )}

          {/* Optional search when team is large */}
          {staffList.length > 7 && (
            <div className="relative mb-1">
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
                className="w-full h-9 ps-8 pe-7 rounded-[12px] bg-[var(--hover)]/65 text-[13px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:ring-1 focus:ring-[var(--ink)]/20"
              />
              {railQuery && (
                <button
                  type="button"
                  onClick={() => setRailQuery('')}
                  aria-label={L('Clear search', 'Effacer', 'مسح')}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  <X size={13} strokeWidth={2} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {/* Teammate drop-target cards */}
          <div className="flex flex-col gap-1.5 lg:flex-1 lg:min-h-0 lg:overflow-y-auto overflow-x-hidden px-1.5 py-1 pb-6">
            {visibleStaff.map((member) => {
              const st = workload.get(member.id) ?? {
                open: 0,
                done: 0,
                overdue: 0,
                blocked: 0,
              };
              const total = st.open + st.done;
              const progress = total > 0 ? st.done / total : null;
              const ringTone: 'ink' | 'ok' | 'warn' =
                st.overdue > 0 || st.blocked > 0
                  ? 'warn'
                  : total > 0 && st.open === 0
                  ? 'ok'
                  : 'ink';
              const selected = openStaffId === member.id || assigneeFilter === member.id;
              const isHovered = isDragging && dropTargetId === member.id;
              const roleSub = formatRoleSubtitle(member);

              return (
                <button
                  key={member.id}
                  type="button"
                  aria-pressed={openStaffId === member.id}
                  onClick={(e) => onOpenStaff(member.id, e.currentTarget)}
                  onDragOver={(e) => handleTargetDragOver(e, member.id)}
                  onDragLeave={(e) => {
                    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                    if (dropTargetId === member.id) {
                      setDropTargetId(null);
                      setIsAddModeHover(false);
                    }
                  }}
                  onDrop={(e) => handleTargetDrop(e, member.id)}
                  data-drop-target={member.id}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-[14px] text-start transition-all duration-150 ease-out cursor-pointer ${
                    isHovered
                      ? 'bg-[color-mix(in_srgb,var(--brand-fill,var(--pri))_11%,var(--panel))] ring-2 ring-inset ring-[var(--brand-fill,var(--pri))]/75'
                      : justDroppedId === member.id
                      ? 'bg-[color-mix(in_srgb,var(--ok-fg)_12%,var(--panel))] ring-2 ring-inset ring-[var(--ok-fg)]/45'
                      : selected
                      ? 'bg-[var(--hover)]'
                      : isDragging
                      ? 'bg-[var(--hover)]/35 ring-1 ring-inset ring-[var(--line)] hover:bg-[var(--hover)]/60'
                      : 'hover:bg-[var(--hover)]/65'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <AvatarWithRing
                      member={member}
                      size="lg"
                      progress={progress}
                      ringTone={ringTone}
                    />
                    <span className="flex flex-col min-w-0">
                      <span
                        className={`text-[13.5px] leading-[1.3] truncate ${
                          selected || isHovered
                            ? 'text-[var(--ink)] font-semibold'
                            : 'text-[var(--ink)] font-medium'
                        }`}
                      >
                        {member.fullName}
                      </span>
                      {roleSub && (
                        <span className="text-[12px] leading-[1.3] text-[var(--muted)] truncate">
                          {roleSub}
                        </span>
                      )}
                    </span>
                  </span>
                  {renderTeammateMetric(member.id, st)}
                </button>
              );
            })}

            {visibleStaff.length === 0 && (
              <p className="px-2.5 py-4 text-[12.5px] text-[var(--muted)]">
                {L('No matching teammate', 'Aucun membre trouvé', 'لا يوجد عضو مطابق')}
              </p>
            )}
          </div>
        </aside>
      )}

      {/* Adjustable column splitter (double-click or Enter resets to 50/50) */}
      {showTeamRail && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={L(
            'Resize Team and Tasks columns (double-click to reset to 50/50)',
            'Redimensionner les colonnes Équipe et Tâches (double-clic : 50/50)',
            'تغيير عرض عمودي الفريق والمهام (نقر مزدوج للإعادة 50/50)'
          )}
          aria-valuenow={Math.round(splitPct)}
          aria-valuemin={MIN_SPLIT_PCT}
          aria-valuemax={MAX_SPLIT_PCT}
          tabIndex={0}
          title={L(
            'Drag to resize · Double-click for 50/50',
            'Glisser pour ajuster · Double-clic pour 50/50',
            'اسحب لتغيير العرض · نقر مزدوج للتساوي 50/50'
          )}
          onPointerDown={handleSplitterPointerDown}
          onDoubleClick={handleSplitterReset}
          onKeyDown={handleSplitterKeyDown}
          className="hidden lg:flex w-7 shrink-0 self-stretch items-stretch justify-center cursor-col-resize select-none touch-none group focus:outline-none"
        >
          <span
            className={`relative w-px h-full transition-all duration-150 flex items-start justify-center ${
              isResizingSplit
                ? 'w-[2px] bg-[var(--ink)]/30'
                : 'bg-[var(--line)] group-hover:w-[1.5px] group-hover:bg-[var(--ink)]/20 group-focus-visible:w-[2px] group-focus-visible:bg-[var(--ink)]/35'
            }`}
          >
            <span
              aria-hidden="true"
              className={`sticky top-28 mt-6 w-[3px] h-9 rounded-full transition-colors duration-150 ${
                isResizingSplit
                  ? 'bg-[var(--ink)]/45'
                  : 'bg-transparent group-hover:bg-[var(--ink)]/25 group-focus-visible:bg-[var(--ink)]/40'
              }`}
            />
          </span>
        </div>
      )}

      {/* Right (end) Column — Prepared & Active Tasks */}
      <div className="w-full min-w-0 flex-1 flex flex-col lg:h-full lg:min-h-0 lg:overflow-y-auto overflow-x-hidden px-1 pb-8">
        {selectedMember && dispatchView !== 'unassigned' && (
          <div className="mb-3 flex items-center justify-end">
            <button
              type="button"
              onClick={() => onAssigneeFilterChange('All')}
              className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--muted)] hover:text-[var(--ink)] transition-colors cursor-pointer"
            >
              <span>{selectedMember.fullName}</span>
              <X size={13} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Prominent Quick-Prepare input at the top of Unassigned */}
        {dispatchView === 'unassigned' && renderQuickAdd(true)}

        {/* Calm task sections / list */}
        {tasks.length === 0 ? (
          emptyState ?? null
        ) : (
          <div className="flex flex-col gap-7">
            {groupedSections.map((section) => (
              <section key={section.id} className="flex flex-col">
                {section.label && (
                  <div className="flex items-center gap-2 px-3 mb-1.5">
                    <h3 className="text-[12px] font-medium text-[var(--muted)]">
                      {section.label}
                    </h3>
                    <span className="text-[11.5px] text-[var(--muted)]/75 tabular-nums">
                      {section.items.length}
                    </span>
                  </div>
                )}
                <div
                  className="flex flex-col gap-1"
                  role="list"
                  aria-label={
                    section.label || L('Tasks', 'Tâches', 'المهام')
                  }
                >
                  {section.items.map(renderTaskRow)}
                </div>
              </section>
            ))}
          </div>
        )}

        {/* Whisper-quiet inline add at the bottom of Active */}
        {dispatchView === 'active' && renderQuickAdd(false)}
      </div>
    </div>
  );
};
