import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import { LivePopoverPanel } from './live/LivePopoverPanel';

export interface CalendarPopoverProps {
  anchor: HTMLElement | null;
  open: boolean;
  value?: string; // ISO YYYY-MM-DD
  min?: string; // ISO YYYY-MM-DD
  max?: string; // ISO YYYY-MM-DD
  locale?: 'fr' | 'en' | 'ar';
  isRtl?: boolean;
  onSelect: (isoDate: string) => void;
  onRequestClose: (reason?: string) => void;
  placement?: 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end';
}

function parseIsoDate(iso?: string): Date | null {
  if (!iso || typeof iso !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(y, mo, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== d) return null;
  return dt;
}

export function toIsoDate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(iso?: string, locale: 'fr' | 'en' | 'ar' = 'fr'): string {
  const dt = parseIsoDate(iso);
  if (!dt) return '';
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  if (locale === 'en') return `${mm}/${dd}/${yyyy}`;
  return `${dd}/${mm}/${yyyy}`;
}

function detectLocale(explicit?: 'fr' | 'en' | 'ar'): 'fr' | 'en' | 'ar' {
  if (explicit) return explicit;
  if (typeof document !== 'undefined') {
    const lang = (document.documentElement.lang || '').toLowerCase();
    if (lang.startsWith('ar')) return 'ar';
    if (lang.startsWith('en')) return 'en';
    if (lang.startsWith('fr')) return 'fr';
  }
  return 'fr';
}

const WEEKDAYS: Record<'fr' | 'en' | 'ar', string[]> = {
  fr: ['lu', 'ma', 'me', 'je', 've', 'sa', 'di'],
  en: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
  ar: ['ن', 'ث', 'ر', 'خ', 'ج', 'س', 'ح'],
};

const LABELS: Record<'fr' | 'en' | 'ar', { today: string; clear: string; prev: string; next: string; chooseMonth: string }> = {
  fr: {
    today: "Aujourd'hui",
    clear: 'Effacer',
    prev: 'Mois précédent',
    next: 'Mois suivant',
    chooseMonth: 'Choisir le mois et l’année',
  },
  en: {
    today: 'Today',
    clear: 'Clear',
    prev: 'Previous month',
    next: 'Next month',
    chooseMonth: 'Choose month and year',
  },
  ar: {
    today: 'اليوم',
    clear: 'مسح',
    prev: 'الشهر السابق',
    next: 'الشهر التالي',
    chooseMonth: 'اختر الشهر والسنة',
  },
};

function getMonthName(year: number, monthIndex: number, locale: 'fr' | 'en' | 'ar', format: 'long' | 'short' = 'long'): string {
  const intlLocale = locale === 'ar' ? 'ar-DZ' : locale === 'en' ? 'en-US' : 'fr-FR';
  try {
    return new Intl.DateTimeFormat(intlLocale, { month: format }).format(new Date(year, monthIndex, 1));
  } catch {
    return `${monthIndex + 1}`;
  }
}

export function CalendarPopover({
  anchor,
  open,
  value,
  min,
  max,
  locale: explicitLocale,
  isRtl = false,
  onSelect,
  onRequestClose,
  placement,
}: CalendarPopoverProps) {
  const locale = detectLocale(explicitLocale);
  const copy = LABELS[locale];
  const weekdays = WEEKDAYS[locale];
  const resolvedPlacement = placement ?? (isRtl ? 'bottom-end' : 'bottom-start');

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, [open]);
  const todayIso = useMemo(() => toIsoDate(today), [today]);

  const selectedDate = useMemo(() => parseIsoDate(value), [value]);
  const minDate = useMemo(() => parseIsoDate(min), [min]);
  const maxDate = useMemo(() => parseIsoDate(max), [max]);

  const [viewYear, setViewYear] = useState<number>(() => (selectedDate ?? today).getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => (selectedDate ?? today).getMonth());
  const [mode, setMode] = useState<'days' | 'months'>('days');

  useEffect(() => {
    if (open) {
      const target = selectedDate ?? today;
      setViewYear(target.getFullYear());
      setViewMonth(target.getMonth());
      setMode('days');
    }
  }, [open, selectedDate?.getTime(), today.getTime()]);

  const cells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    // Monday-first index (0 = Mon .. 6 = Sun)
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const gridStart = new Date(viewYear, viewMonth, 1 - startOffset);
    const items: Array<{ date: Date; iso: string; inMonth: boolean; isDisabled: boolean }> = [];
    for (let i = 0; i < 42; i++) {
      const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const iso = toIsoDate(dt);
      const inMonth = dt.getMonth() === viewMonth;
      const beforeMin = minDate ? dt.getTime() < minDate.getTime() : false;
      const afterMax = maxDate ? dt.getTime() > maxDate.getTime() : false;
      items.push({ date: dt, iso, inMonth, isDisabled: beforeMin || afterMax });
    }
    return items;
  }, [viewYear, viewMonth, minDate, maxDate]);

  const stepMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const monthNames = useMemo(
    () => Array.from({ length: 12 }, (_, idx) => getMonthName(viewYear, idx, locale, 'short')),
    [viewYear, locale]
  );

  const monthTitle = `${getMonthName(viewYear, viewMonth, locale, 'long')} ${viewYear}`;
  const isTodayDisabled =
    (minDate ? today.getTime() < minDate.getTime() : false) ||
    (maxDate ? today.getTime() > maxDate.getTime() : false);

  return (
    <LivePopoverPanel
      anchor={anchor}
      open={open}
      role="dialog"
      focus={null}
      placement={resolvedPlacement}
      width={296}
      onRequestClose={onRequestClose}
      aria-label={monthTitle}
      className="!p-0"
      style={{ borderRadius: 18, overflow: 'hidden' }}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="w-full p-4 select-none bg-[var(--atr-pop)] text-[var(--ink)]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header: Month / Year selector + Calm steppers */}
        <div className="flex items-center justify-between gap-2 mb-3.5 px-0.5">
          {mode === 'days' ? (
            <button
              type="button"
              data-no-liquid="true"
              onClick={() => setMode('months')}
              aria-label={copy.chooseMonth}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 -ms-2 rounded-[10px] t-label font-semibold text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer capitalize"
            >
              <span>{monthTitle}</span>
              <ChevronDown
                size={14}
                strokeWidth={2}
                aria-hidden="true"
                className="text-[var(--muted)] !w-3.5 !h-3.5"
              />
            </button>
          ) : (
            <button
              type="button"
              data-no-liquid="true"
              onClick={() => setMode('days')}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 -ms-2 rounded-[10px] t-label font-semibold text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer tabular-nums"
            >
              <span>{viewYear}</span>
              <ChevronDown
                size={14}
                strokeWidth={2}
                aria-hidden="true"
                className="text-[var(--muted)] rotate-180 transition-transform"
              />
            </button>
          )}

          <div className="flex items-center gap-1">
            <button
              type="button"
              data-no-liquid="true"
              onClick={() => (mode === 'days' ? stepMonth(-1) : setViewYear((y) => y - 1))}
              aria-label={copy.prev}
              className="w-8 h-8 rounded-[10px] inline-flex items-center justify-center text-[var(--text-2)] hover:text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer"
            >
              {isRtl ? <ChevronRight size={16} strokeWidth={2} aria-hidden="true" /> : <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />}
            </button>
            <button
              type="button"
              data-no-liquid="true"
              onClick={() => (mode === 'days' ? stepMonth(1) : setViewYear((y) => y + 1))}
              aria-label={copy.next}
              className="w-8 h-8 rounded-[10px] inline-flex items-center justify-center text-[var(--text-2)] hover:text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer"
            >
              {isRtl ? <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" /> : <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {mode === 'months' ? (
          /* Quick Year / Month Grid (makes DOB & long jumps effortless) */
          <div className="grid grid-cols-3 gap-1.5 py-2">
            {monthNames.map((label, idx) => {
              const isSelectedMonth = selectedDate && selectedDate.getFullYear() === viewYear && selectedDate.getMonth() === idx;
              const isCurrentMonth = today.getFullYear() === viewYear && today.getMonth() === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  data-no-liquid="true"
                  onClick={() => {
                    setViewMonth(idx);
                    setMode('days');
                  }}
                  className={[
                    'h-10 rounded-[12px] t-small capitalize transition-colors cursor-pointer flex items-center justify-center',
                    isSelectedMonth
                      ? 'bg-[var(--ink)] text-[var(--atr-pop)] font-semibold'
                      : isCurrentMonth
                      ? 'bg-[var(--chip)] text-[var(--ink)] font-semibold hover:bg-[var(--hover)]'
                      : 'text-[var(--ink)] font-medium hover:bg-[var(--hover)]',
                  ].join(' ')}
                >
                  {label}
                </button>
              );
            })}
          </div>
        ) : (
          <>
            {/* Weekday headers */}
            <div className="grid grid-cols-7 mb-1.5">
              {weekdays.map((wd, i) => (
                <div
                  key={i}
                  className="h-7 flex items-center justify-center t-cap font-medium text-[var(--muted)] uppercase tracking-wide"
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* 6x7 day grid */}
            <div className="grid grid-cols-7 gap-y-0.5">
              {cells.map((cell) => {
                const isSelected = Boolean(value && value.slice(0, 10) === cell.iso);
                const isToday = cell.iso === todayIso;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    data-no-liquid="true"
                    disabled={cell.isDisabled}
                    aria-pressed={isSelected}
                    aria-current={isToday ? 'date' : undefined}
                    onClick={() => {
                      if (cell.isDisabled) return;
                      onSelect(cell.iso);
                      onRequestClose('select');
                    }}
                    className={[
                      'relative w-9 h-9 mx-auto rounded-[11px] flex flex-col items-center justify-center tabular-nums t-small transition-colors',
                      cell.isDisabled
                        ? 'opacity-25 cursor-not-allowed text-[var(--muted)]'
                        : 'cursor-pointer',
                      isSelected
                        ? 'bg-[var(--ink)] text-[var(--atr-pop)] font-semibold shadow-sm'
                        : isToday
                        ? 'bg-[var(--chip)] text-[var(--ink)] font-semibold hover:bg-[var(--hover)]'
                        : cell.inMonth
                        ? 'text-[var(--ink)] font-normal hover:bg-[var(--hover)]'
                        : 'text-[var(--muted)] opacity-55 hover:bg-[var(--hover)] hover:opacity-85',
                    ].join(' ')}
                  >
                    <span className="leading-none">{cell.date.getDate()}</span>
                    {isToday && !isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-1 w-1 h-1 rounded-full bg-[var(--ink)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* Calm Footer — zero divider line, pure spacing */}
        <div className="flex items-center justify-between mt-3.5 pt-1 px-0.5">
          <button
            type="button"
            data-no-liquid="true"
            onClick={() => {
              onSelect('');
              onRequestClose('clear');
            }}
            className="h-8 px-2.5 -ms-2 rounded-[10px] t-small font-medium text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer"
          >
            {copy.clear}
          </button>
          <button
            type="button"
            data-no-liquid="true"
            disabled={isTodayDisabled}
            onClick={() => {
              if (isTodayDisabled) return;
              onSelect(todayIso);
              onRequestClose('today');
            }}
            className="h-8 px-2.5 -me-2 rounded-[10px] t-small font-semibold text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            {copy.today}
          </button>
        </div>
      </div>
    </LivePopoverPanel>
  );
}

export default CalendarPopover;
