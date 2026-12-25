import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Play,
  Search,
  ShieldAlert,
  ShieldOff,
  X,
} from 'lucide-react';
import { Button, Toggle } from '@/atrium/core';
import { LiveSegmentedControl } from '../../ui/live/LiveSegmentedControl';
import { EmptyState } from '../../../atrium/components/EmptyState';
import { downloadCsvSafe } from '../../ui/kinetic';
import { LabelInput } from '../../ui/LabelInput';
import { toAlgiersDateString } from '../../../utils/categoryContextRegistry';
import type {
  AutomationRule,
  AutomationRunLog,
  SupportedLanguage,
} from '../../../types/index';

export interface AutomationsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  rules: AutomationRule[];
  runLogs: AutomationRunLog[];
  isReadOnly: boolean;
  language: SupportedLanguage;
  onRunRule: (rule: AutomationRule) => void;
  onUpdateRule: (
    ruleId: string,
    patch: Partial<Pick<AutomationRule, 'isEnabled' | 'dryRun' | 'killSwitched' | 'dailyCap'>>
  ) => void;
}

export const AutomationsDrawer: React.FC<AutomationsDrawerProps> = ({
  isOpen,
  onClose,
  rules,
  runLogs,
  isReadOnly,
  language,
  onRunRule,
  onUpdateRule,
}) => {
  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const L = (en: string, fr: string, ar: string) => (isAr ? ar : isFr ? fr : en);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'enabled' | 'paused'>('all');
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const focusTimer = window.setTimeout(() => closeBtnRef.current?.focus(), 40);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [isOpen, onClose]);

  const counts = useMemo(() => {
    const enabled = rules.filter((r) => r.isEnabled && !r.killSwitched).length;
    const paused = rules.length - enabled;
    return { all: rules.length, enabled, paused };
  }, [rules]);

  const filteredRules = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rules.filter((rule) => {
      if (statusFilter === 'enabled' && (!rule.isEnabled || rule.killSwitched)) return false;
      if (statusFilter === 'paused' && rule.isEnabled && !rule.killSwitched) return false;
      if (q) {
        const hay = `${rule.name} ${rule.triggerEvent} ${rule.ruleConfig.priority}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rules, query, statusFilter]);

  const handleExport = () => {
    downloadCsvSafe(
      `automation_rules_${toAlgiersDateString()}.csv`,
      ['ID', 'Rule', 'Trigger', 'Enabled', 'DryRun', 'KillSwitched', 'RunsToday', 'DailyCap'],
      filteredRules.map((r) => [
        r.id,
        r.name,
        r.triggerEvent,
        String(r.isEnabled),
        String(r.dryRun),
        String(r.killSwitched),
        String(r.runsToday),
        String(r.dailyCap),
      ])
    );
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={L('Automations', 'Règles automatiques', 'الأتمتة')}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* Quiet frosted backdrop */}
      <button
        type="button"
        aria-label={L('Close automations', 'Fermer les automatisations', 'إغلاق الأتمتة')}
        onClick={onClose}
        className="fixed inset-0 bg-black/25 dark:bg-black/55 backdrop-blur-[2px] transition-opacity cursor-default"
      />

      {/* Slide-over panel */}
      <aside className="relative z-10 w-full max-w-[540px] h-full bg-[var(--panel)] border-s border-[var(--line)] shadow-[0_24px_64px_rgba(15,15,20,0.18)] flex flex-col animate-in slide-in-from-end duration-200">
        {/* Header */}
        <header className="flex items-start justify-between gap-4 px-6 pt-6 pb-4 border-b border-[var(--line)] shrink-0">
          <div className="min-w-0">
            <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-[var(--ink)] flex items-center gap-2.5">
              <ShieldAlert size={18} strokeWidth={1.8} className="text-[var(--muted)] shrink-0" aria-hidden="true" />
              <span>{L('Automations', 'Règles automatiques', 'الأتمتة')}</span>
            </h2>
            <p className="mt-1 text-[13px] text-[var(--muted)]">
              {L(
                'Control automated task creation, dry-run previews, and safety caps.',
                'Gérez la création automatique de tâches, les simulations et les plafonds.',
                'إدارة إنشاء المهام التلقائي والمعاينة وضوابط الأمان.'
              )}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleExport}
              disabled={filteredRules.length === 0}
              aria-label={L('Export rules CSV', 'Exporter CSV', 'تصدير CSV')}
              title={L('Export rules CSV', 'Exporter CSV', 'تصدير CSV')}
              className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download size={16} strokeWidth={1.8} aria-hidden="true" />
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label={L('Close', 'Fermer', 'إغلاق')}
              className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer"
            >
              <X size={18} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Controls row */}
        <div className="px-6 py-4 flex flex-col gap-3 border-b border-[var(--line)] shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <LiveSegmentedControl
              size="md"
              variant="neutral"
              aria-label={L('Filter automation rules', 'Filtrer les règles', 'تصفية القواعد')}
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as 'all' | 'enabled' | 'paused')}
              options={[
                {
                  value: 'all',
                  'aria-label': L('All', 'Toutes', 'الكل'),
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <span>{L('All', 'Toutes', 'الكل')}</span>
                      <span className="text-[11.5px] opacity-60 tabular-nums">{counts.all}</span>
                    </span>
                  ),
                },
                {
                  value: 'enabled',
                  'aria-label': L('Active', 'Actives', 'مفعلة'),
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <span>{L('Active', 'Actives', 'مفعلة')}</span>
                      <span className="text-[11.5px] opacity-60 tabular-nums">{counts.enabled}</span>
                    </span>
                  ),
                },
                {
                  value: 'paused',
                  'aria-label': L('Paused', 'Pause', 'متوقفة'),
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <span>{L('Paused', 'Pause', 'متوقفة')}</span>
                      <span className="text-[11.5px] opacity-60 tabular-nums">{counts.paused}</span>
                    </span>
                  ),
                },
              ]}
            />
          </div>
          {rules.length > 3 && (
            <div className="relative">
              <Search
                size={15}
                strokeWidth={1.8}
                aria-hidden="true"
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={L('Search rules...', 'Rechercher une règle...', 'بحث في القواعد...')}
                className="w-full h-9 ps-9 pe-8 rounded-[10px] bg-[var(--hover)]/70 text-[13px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:ring-1 focus:ring-[var(--ink)]/20"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label={L('Clear search', 'Effacer', 'مسح')}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  <X size={13} strokeWidth={2} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Rules list */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 [scrollbar-width:thin]">
          {filteredRules.length === 0 ? (
            <EmptyState
              variant="compact"
              icon={<ShieldAlert size={20} strokeWidth={1.8} aria-hidden="true" />}
              title={L('No matching rules', 'Aucune règle trouvée', 'لا توجد قواعد مطابقة')}
              description={L(
                'Adjust the filter or search query to inspect automation rules.',
                'Modifiez le filtre ou la recherche pour afficher les règles.',
                'عدّل الفلتر أو البحث لعرض القواعد.'
              )}
            />
          ) : (
            <div className="flex flex-col divide-y divide-[var(--line)]">
              {filteredRules.map((rule) => {
                const isExpanded = expandedRuleId === rule.id;
                const logs = runLogs.filter((l) => l.ruleId === rule.id).slice(0, 5);
                const stateLabel = rule.killSwitched
                  ? L('Kill-switched', 'Coupe-circuit', 'إيقاف طارئ')
                  : rule.isEnabled
                  ? rule.dryRun
                    ? L('Dry-run', 'Simulation', 'معاينة')
                    : L('Live', 'Active', 'مباشر')
                  : L('Paused', 'Pause', 'متوقفة');
                const stateTone = rule.killSwitched
                  ? 'text-[var(--danger-fg)]'
                  : rule.isEnabled
                  ? rule.dryRun
                    ? 'text-[var(--warn-fg)]'
                    : 'text-[var(--ok-fg)]'
                  : 'text-[var(--muted)]';

                return (
                  <div key={rule.id} className="py-4 first:pt-1">
                    {/* Summary row */}
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => setExpandedRuleId((prev) => (prev === rule.id ? null : rule.id))}
                        aria-expanded={isExpanded}
                        className="flex-1 min-w-0 text-start cursor-pointer group"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-[var(--muted)] group-hover:text-[var(--ink)] transition-colors shrink-0">
                            {isExpanded ? (
                              <ChevronDown size={15} strokeWidth={2} aria-hidden="true" />
                            ) : (
                              <ChevronRight size={15} strokeWidth={2} className="rtl:rotate-180" aria-hidden="true" />
                            )}
                          </span>
                          <span className="text-[14.5px] font-medium text-[var(--ink)] truncate">
                            {rule.name}
                          </span>
                        </div>
                        <div className="mt-1 ps-[23px] flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-[var(--muted)] tabular-nums">
                          <span className={`font-medium ${stateTone}`}>{stateLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-[200px]">{rule.triggerEvent}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {rule.runsToday}/{rule.dailyCap} {L('today', 'auj.', 'اليوم')}
                          </span>
                        </div>
                      </button>

                      {!isReadOnly && (
                        <div className="flex items-center gap-2 shrink-0 pt-0.5">
                          <Toggle
                            checked={rule.isEnabled && !rule.killSwitched}
                            disabled={isReadOnly || rule.killSwitched}
                            aria-label={L(`Toggle ${rule.name}`, `Activer ${rule.name}`, `تبديل ${rule.name}`)}
                            onCheckedChange={(v) => onUpdateRule(rule.id, { isEnabled: v })}
                          />
                        </div>
                      )}
                    </div>

                    {/* Expanded safety controls & execution logs */}
                    {isExpanded && (
                      <div className="mt-4 ps-[23px] flex flex-col gap-4">
                        <div className="flex flex-wrap items-center gap-2">
                          {!isReadOnly && (
                            <>
                              <Button
                                type="button"
                                tone="accent"
                                size="sm"
                                leading={<Play size={14} strokeWidth={2} aria-hidden="true" />}
                                onClick={() => onRunRule(rule)}
                              >
                                {rule.dryRun
                                  ? L('Simulate', 'Simuler', 'معاينة')
                                  : L('Run Now', 'Exécuter', 'تشغيل')}
                              </Button>
                              <Button
                                type="button"
                                tone="soft"
                                size="sm"
                                leading={<ShieldOff size={14} strokeWidth={2} aria-hidden="true" />}
                                onClick={() =>
                                  onUpdateRule(rule.id, { killSwitched: !rule.killSwitched })
                                }
                              >
                                {rule.killSwitched
                                  ? L('Reset Kill Switch', 'Réarmer', 'إعادة التفعيل')
                                  : L('Kill Switch', 'Coupe-circuit', 'إيقاف طارئ')}
                              </Button>
                            </>
                          )}
                        </div>

                        <div className="rounded-[14px] bg-[var(--hover)]/65 p-4 flex flex-col gap-3">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[13px] font-medium text-[var(--ink)]">
                              {L('Dry-run preview only', 'Simulation uniquement (Dry-run)', 'وضع المعاينة فقط')}
                            </span>
                            <Toggle
                              checked={rule.dryRun}
                              disabled={isReadOnly}
                              onCheckedChange={(v) => onUpdateRule(rule.id, { dryRun: v })}
                            />
                          </div>
                          <div className="pt-3 border-t border-[var(--line)]">
                            <LabelInput
                              type="number"
                              disabled={isReadOnly}
                              label={L('Daily task cap', 'Plafond journalier', 'الحد اليومي للمهام')}
                              value={String(rule.dailyCap)}
                              onChange={(val) =>
                                onUpdateRule(rule.id, {
                                  dailyCap: Math.max(1, Number(val || 10)),
                                })
                              }
                            />
                          </div>
                          <div className="pt-2 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--muted)] tabular-nums">
                            <span>
                              {L('Lead offset', 'Échéance', 'المهلة')}: +{rule.ruleConfig.dueOffsetHours}h
                            </span>
                            <span>
                              {L('Last reset', 'Dernière RAZ', 'آخر ضبط')}: {rule.lastResetDate}
                            </span>
                          </div>
                        </div>

                        {/* Recent execution logs */}
                        <div>
                          <div className="text-[12px] font-medium text-[var(--muted)] mb-2">
                            {L('Recent runs', 'Exécutions récentes', 'سجل التشغيل')}
                          </div>
                          {logs.length === 0 ? (
                            <p className="text-[12.5px] text-[var(--muted)]/85">
                              {L(
                                'No executions logged yet.',
                                'Aucune exécution enregistrée.',
                                'لا توجد عمليات تشغيل بعد.'
                              )}
                            </p>
                          ) : (
                            <div className="flex flex-col divide-y divide-[var(--line)] rounded-[12px] bg-[var(--hover)]/40 px-3">
                              {logs.map((log) => (
                                <div
                                  key={log.id}
                                  className="py-2 flex items-center justify-between gap-3 text-[12px] tabular-nums"
                                >
                                  <div className="min-w-0 truncate text-[var(--ink)]">
                                    <span className="font-medium uppercase">{log.mode}</span>
                                    <span className="text-[var(--muted)]">
                                      {' '}· {log.createdTaskCount} {L('created', 'créées', 'منشأة')} ({log.matchedCount} {L('matched', 'corresp.', 'مطابقة')})
                                    </span>
                                  </div>
                                  <span className="text-[var(--muted)] shrink-0">
                                    {new Date(log.createdAt).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
