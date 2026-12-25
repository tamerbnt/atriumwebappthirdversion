import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Mail,
  Phone,
  Plus,
} from 'lucide-react';
import { EmptyState } from '../../../atrium/components/EmptyState';
import { LiveSegmentedControl } from '../../ui/live/LiveSegmentedControl';
import {
  KineticSlideOverInspector,
  InspectorCard,
  InspectorKeyValue,
  InspectorListItem,
  InspectorProgressBar,
  InspectorSection,
  InspectorWideButton,
  computeInitialsColor,
  extractInitials,
} from '../../ui/kinetic';
import { showToast } from '../../../services/store';
import { toAlgiersDateString } from '../../../utils/categoryContextRegistry';
import type {
  AtriumTask,
  StaffMember,
  SupportedLanguage,
} from '../../../types/index';

export interface StaffTasksInspectorDrawerProps {
  isOpen: boolean;
  staff: StaffMember | null;
  allStaff: StaffMember[];
  allTasks: AtriumTask[];
  openerElement?: HTMLElement | null;
  isReadOnly: boolean;
  language: SupportedLanguage;
  onClose: () => void;
  onSelectStaff: (staff: StaffMember) => void;
  onOpenTask: (taskId: string) => void;
  onAddTaskForStaff: (staffId: string) => void;
}

const formatRole = (member: StaffMember | null): string => {
  if (!member) return '';
  if (member.customJobTitle?.trim()) return member.customJobTitle.trim();
  const raw = member.roleKey || member.role || '';
  return raw.replace(/[_-]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
};

const formatDue = (
  dueAt: string | null | undefined,
  isDone: boolean,
  language: SupportedLanguage
): string | null => {
  if (!dueAt) return null;
  const d = new Date(dueAt);
  if (Number.isNaN(d.getTime())) return null;
  const todayStr = toAlgiersDateString(new Date());
  const dueStr = toAlgiersDateString(d);
  if (dueStr === todayStr) {
    return language === 'ar' ? 'اليوم' : language === 'fr' ? "Aujourd'hui" : 'Today';
  }
  const locale = language === 'ar' ? 'ar-DZ' : language === 'fr' ? 'fr-FR' : 'en-GB';
  const label = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(d);
  if (!isDone && d.getTime() < Date.now()) {
    return language === 'ar' ? `متأخر · ${label}` : language === 'fr' ? `En retard · ${label}` : `Overdue · ${label}`;
  }
  return label;
};

export const StaffTasksInspectorDrawer: React.FC<StaffTasksInspectorDrawerProps> = ({
  isOpen,
  staff,
  allStaff,
  allTasks,
  openerElement,
  isReadOnly,
  language,
  onClose,
  onSelectStaff,
  onOpenTask,
  onAddTaskForStaff,
}) => {
  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const L = (en: string, fr: string, ar: string) => (isAr ? ar : isFr ? fr : en);

  const [taskScope, setTaskScope] = useState<'active' | 'done'>('active');

  const stats = useMemo(() => {
    if (!staff) {
      return {
        activeTasks: [] as AtriumTask[],
        doneTasks: [] as AtriumTask[],
        overdueCount: 0,
        blockedCount: 0,
        completionPct: 0,
      };
    }
    const nowMs = Date.now();
    const activeTasks: AtriumTask[] = [];
    const doneTasks: AtriumTask[] = [];
    let overdueCount = 0;
    let blockedCount = 0;

    for (const task of allTasks) {
      if (task.deletedAt || task.archivedAt || task.status === 'cancelled') continue;
      if (!task.assignees.some((a) => a.staffId === staff.id)) continue;
      if (task.status === 'done') {
        doneTasks.push(task);
      } else {
        activeTasks.push(task);
        if (task.status === 'blocked') blockedCount += 1;
        if (task.dueAt && new Date(task.dueAt).getTime() < nowMs) overdueCount += 1;
      }
    }

    const total = activeTasks.length + doneTasks.length;
    const completionPct = total > 0 ? Math.round((doneTasks.length / total) * 100) : 0;

    // Sort active tasks: blocked & overdue first, then by due date
    activeTasks.sort((a, b) => {
      const aUrg = (a.status === 'blocked' ? 2 : 0) + (a.dueAt && new Date(a.dueAt).getTime() < nowMs ? 1 : 0);
      const bUrg = (b.status === 'blocked' ? 2 : 0) + (b.dueAt && new Date(b.dueAt).getTime() < nowMs ? 1 : 0);
      if (aUrg !== bUrg) return bUrg - aUrg;
      const aTime = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
      const bTime = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    });

    return { activeTasks, doneTasks, overdueCount, blockedCount, completionPct };
  }, [staff, allTasks]);

  const statusText = useMemo(() => {
    if (!staff) return undefined;
    if (stats.blockedCount > 0 || stats.overdueCount > 0) {
      return L('Needs attention', 'Attention requise', 'تحتاج متابعة');
    }
    if (stats.activeTasks.length === 0 && stats.doneTasks.length > 0) {
      return L('All caught up', 'À jour', 'كل المهام منجزة');
    }
    return staff.isClockedInToday
      ? L('Clocked in', 'Présent', 'حاضر اليوم')
      : L('On track', 'En cours', 'مستقر');
  }, [staff, stats, isAr, isFr]);

  const handleCopyToast = () => {
    showToast({
      type: 'info',
      title: L('Copied', 'Copié', 'تم النسخ'),
      message: '',
    });
  };

  const stateBadgeForTask = (
    task: AtriumTask
  ): { label: string; tone: 'ok' | 'danger' | 'warn' | 'accent' | 'neutral' } => {
    if (task.status === 'done') return { label: L('Done', 'Terminée', 'منجزة'), tone: 'ok' };
    if (task.status === 'blocked') return { label: L('Blocked', 'Bloquée', 'متوقفة'), tone: 'danger' };
    if (task.status === 'in_review') return { label: L('Review', 'Revue', 'مراجعة'), tone: 'warn' };
    if (task.status === 'waiting_external') return { label: L('Waiting', 'Attente', 'انتظار'), tone: 'warn' };
    if (task.status === 'in_progress') return { label: L('In progress', 'En cours', 'قيد التنفيذ'), tone: 'accent' };
    return { label: L('To do', 'À faire', 'للإنجاز'), tone: 'neutral' };
  };

  const visibleTasks = taskScope === 'done' ? stats.doneTasks : stats.activeTasks;

  return (
    <KineticSlideOverInspector<StaffMember>
      isOpen={isOpen && Boolean(staff)}
      item={staff}
      allItems={allStaff}
      keyExtractor={(m) => m.id}
      openerElement={openerElement}
      language={language}
      chromeVariant="calm"
      title={staff?.fullName || ''}
      subtitle={formatRole(staff)}
      avatarText={staff ? extractInitials(staff.fullName) : ''}
      avatarColor={staff ? computeInitialsColor(staff.id) : 'var(--pri)'}
      statusLabel={statusText}
      holdToDelete={false}
      onClose={onClose}
      onSelectItem={onSelectStaff}
      renderBody={(activeStaff) => {
        const progressTone =
          stats.blockedCount > 0 || stats.overdueCount > 0
            ? 'warn'
            : stats.activeTasks.length === 0 && stats.doneTasks.length > 0
            ? 'ok'
            : 'accent';

        return (
          <div className="flex flex-col gap-[var(--s4,16px)]">
            {/* Section 1: Calm Workload & Completion Snapshot */}
            <InspectorSection
              index={0}
              title={L('Workload & Completion', 'Charge & Avancement', 'العبء والإنجاز')}
            >
              <div className="flex flex-col gap-[var(--s3,12px)]">
                <InspectorCard>
                  <InspectorKeyValue
                    label={L('Open tasks', 'Tâches en cours', 'المهام النشطة')}
                    value={String(stats.activeTasks.length)}
                  />
                  <InspectorKeyValue
                    label={L('Completed', 'Terminées', 'المنجزة')}
                    value={String(stats.doneTasks.length)}
                    tone={stats.doneTasks.length > 0 ? 'ok' : 'default'}
                  />
                  {(stats.overdueCount > 0 || stats.blockedCount > 0) && (
                    <InspectorKeyValue
                      label={L('Overdue / Blocked', 'Retards / Bloquées', 'متأخرة / متوقفة')}
                      value={String(stats.overdueCount + stats.blockedCount)}
                      tone="danger"
                    />
                  )}
                  <InspectorKeyValue
                    label={L('Completion', 'Progression', 'نسبة الإنجاز')}
                    value={`${stats.completionPct}%`}
                    tone={progressTone === 'ok' ? 'ok' : 'default'}
                    isLast
                  />
                  <div className="pt-2">
                    <InspectorProgressBar
                      percent={stats.completionPct}
                      tone={progressTone}
                      animateKey={`${activeStaff.id}-${stats.completionPct}`}
                    />
                  </div>
                </InspectorCard>

                {!isReadOnly && (
                  <InspectorWideButton
                    label={L('Assign new task', 'Nouvelle tâche', 'تعيين مهمة جديدة')}
                    icon={<Plus size={16} strokeWidth={2} aria-hidden="true" />}
                    tone="dark"
                    onClick={() => onAddTaskForStaff(activeStaff.id)}
                  />
                )}
              </div>
            </InspectorSection>

            {/* Section 2: Assigned Tasks & State */}
            <InspectorSection
              index={1}
              title={L('Tasks', 'Tâches', 'المهام')}
              action={
                <LiveSegmentedControl
                  size="md"
                  variant="neutral"
                  aria-label={L('Filter member tasks', 'Filtrer les tâches', 'تصفية مهام العضو')}
                  value={taskScope}
                  onValueChange={(v) => setTaskScope(v as 'active' | 'done')}
                  options={[
                    {
                      value: 'active',
                      'aria-label': L('Active', 'En cours', 'النشطة'),
                      label: (
                        <span className="inline-flex items-center gap-1">
                          <span>{L('Active', 'En cours', 'النشطة')}</span>
                          <span className="text-[11px] opacity-60 tabular-nums">
                            {stats.activeTasks.length}
                          </span>
                        </span>
                      ),
                    },
                    {
                      value: 'done',
                      'aria-label': L('Done', 'Terminées', 'المنجزة'),
                      label: (
                        <span className="inline-flex items-center gap-1">
                          <span>{L('Done', 'Terminées', 'المنجزة')}</span>
                          <span className="text-[11px] opacity-60 tabular-nums">
                            {stats.doneTasks.length}
                          </span>
                        </span>
                      ),
                    },
                  ]}
                />
              }
            >
              {visibleTasks.length === 0 ? (
                <EmptyState
                  variant="compact"
                  icon={<CheckCircle2 size={20} strokeWidth={1.8} aria-hidden="true" />}
                  title={
                    taskScope === 'done'
                      ? L('No completed tasks yet', 'Aucune tâche terminée', 'لا توجد مهام منجزة')
                      : L('No open tasks', 'Aucune tâche en cours', 'لا توجد مهام نشطة')
                  }
                  description={
                    taskScope === 'done'
                      ? L(
                          'Completed assignments for this member will appear here.',
                          'Les tâches terminées apparaîtront ici.',
                          'ستظهر المهام المنجزة هنا.'
                        )
                      : L(
                          'Drag a task onto their card or assign one above.',
                          'Glissez une tâche sur sa carte ou assignez-en une ci-dessus.',
                          'اسحب مهمة على بطاقته أو أضف مهمة أعلاه.'
                        )
                  }
                />
              ) : (
                <InspectorCard>
                  {visibleTasks.map((task, idx) => {
                    const doneChecks = task.checklist?.filter((c) => c.done).length ?? 0;
                    const totalChecks = task.checklist?.length ?? 0;
                    const due = formatDue(task.dueAt, task.status === 'done', language);
                    const subParts = [
                      totalChecks > 0 ? `${doneChecks}/${totalChecks}` : null,
                      due,
                    ].filter(Boolean);
                    return (
                      <InspectorListItem
                        key={task.id}
                        title={task.title}
                        subtitle={subParts.length > 0 ? subParts.join(' · ') : undefined}
                        badge={stateBadgeForTask(task)}
                        onClick={() => onOpenTask(task.id)}
                        isLast={idx === visibleTasks.length - 1}
                      />
                    );
                  })}
                </InspectorCard>
              )}
            </InspectorSection>

            {/* Section 3: Key Details (Attendance & Contact — minimal, zero clutter) */}
            <InspectorSection
              index={2}
              title={L('Details', 'Informations', 'التفاصيل')}
            >
              <InspectorCard>
                <InspectorKeyValue
                  icon={<Clock size={14} strokeWidth={1.8} aria-hidden="true" />}
                  label={L('Attendance', 'Pointage', 'الحضور')}
                  value={
                    activeStaff.isClockedInToday
                      ? activeStaff.lastClockInTime
                        ? `${L('Clocked in', 'Présent', 'حاضر')} · ${activeStaff.lastClockInTime}`
                        : L('Clocked in', 'Présent', 'حاضر')
                      : L('Not clocked in', 'Non pointé', 'غير مسجل')
                  }
                  tone={activeStaff.isClockedInToday ? 'ok' : 'default'}
                  isLast={!activeStaff.phoneNumber && !activeStaff.email}
                />
                {activeStaff.phoneNumber && (
                  <InspectorKeyValue
                    icon={<Phone size={14} strokeWidth={1.8} aria-hidden="true" />}
                    label={L('Phone', 'Téléphone', 'الهاتف')}
                    value={activeStaff.phoneNumber}
                    copyText={activeStaff.phoneNumber}
                    onCopied={handleCopyToast}
                    isLast={!activeStaff.email}
                  />
                )}
                {activeStaff.email && (
                  <InspectorKeyValue
                    icon={<Mail size={14} strokeWidth={1.8} aria-hidden="true" />}
                    label={L('Email', 'Email', 'البريد')}
                    value={activeStaff.email}
                    copyText={activeStaff.email}
                    onCopied={handleCopyToast}
                    mono={false}
                    isLast
                  />
                )}
              </InspectorCard>
            </InspectorSection>
          </div>
        );
      }}
    />
  );
};
