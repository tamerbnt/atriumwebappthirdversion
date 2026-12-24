import React, { useCallback, useRef, useState } from 'react';
import { LivePopoverPanel } from '../../ui/live/LivePopoverPanel';

export type MemberKpiFilterStatus = 'Active' | 'Expiring' | 'Frozen' | 'Expired';

export interface MemberKpisDropdownProps {
  language: string;
  membersLabel: string;
  totalCount: number;
  activeCount: number;
  expiringCount: number;
  frozenCount: number;
  expiredCount: number;
  monthlyInflowCount: number;
  expiryWarningDays: number;
  statusFilter: string;
  onToggleFilter: (status: MemberKpiFilterStatus) => void;
  onClearFilter: () => void;
}

export const MemberKpisDropdown: React.FC<MemberKpisDropdownProps> = React.memo(({
  language,
  membersLabel,
  totalCount,
  activeCount,
  expiringCount,
  frozenCount,
  expiredCount,
  monthlyInflowCount,
  expiryWarningDays,
  statusFilter,
  onToggleFilter,
  onClearFilter,
}) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const membersLower = membersLabel.toLowerCase();

  const hasActiveKpiFilter =
    statusFilter === 'Active' ||
    statusFilter === 'Expiring' ||
    statusFilter === 'Frozen' ||
    statusFilter === 'Expired';

  const hasWarning = expiringCount > 0;
  const hasCritical = expiredCount > 0;

  const buttonLabel = isAr ? 'المؤشرات' : isFr ? 'Indicateurs' : 'KPIs';
  const headerTitle = isAr
    ? `${membersLabel} والتجديد`
    : isFr
    ? `${membersLabel} & Rétention`
    : `${membersLabel} & Retention`;
  const filteredText = isAr ? 'مُصفّى' : isFr ? 'Filtré' : 'Filtered';
  const resetText = isAr ? 'إعادة' : isFr ? 'Effacer' : 'Reset';

  const triggerActiveClasses = hasActiveKpiFilter
    ? 'bg-[var(--hover)] border-[var(--ink)]/20 text-[var(--ink)]'
    : 'bg-[var(--card)] hover:bg-[var(--hover)] border-[var(--line)] text-[var(--ink)]';

  const handleClose = useCallback(() => setOpen(false), []);
  const handleToggleOpen = useCallback(() => setOpen((prev) => !prev), []);

  const handlePickFilter = useCallback(
    (status: MemberKpiFilterStatus) => {
      onToggleFilter(status);
      setOpen(false);
    },
    [onToggleFilter]
  );

  const handleReset = useCallback(() => {
    onClearFilter();
    setOpen(false);
  }, [onClearFilter]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-no-liquid="true"
        data-testid="members-kpis-dropdown-trigger"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={handleToggleOpen}
        className={`relative inline-flex items-center justify-center gap-2 h-[44px] min-h-[44px] px-4 rounded-[12px] border text-[14px] font-medium tracking-[-0.01em] whitespace-nowrap shrink-0 cursor-pointer select-none transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[var(--pri)] focus-visible:outline-offset-2 ${triggerActiveClasses}`}
      >
        <span>{buttonLabel}</span>
        {!hasActiveKpiFilter && hasWarning && (
          <span className="text-[13px] font-semibold leading-none text-[var(--warn-fg)] tabular-nums">
            {expiringCount}
          </span>
        )}
        <span
          data-atr-chev=""
          aria-hidden="true"
          className={`inline-block w-[6px] h-[6px] border-e-[1.5px] border-b-[1.5px] border-current opacity-60 ms-0.5 transition-transform duration-150 ${
            open ? '-rotate-[135deg] translate-y-[1.5px]' : 'rotate-45 -translate-y-[1.5px]'
          }`}
        />
      </button>

      <LivePopoverPanel
        anchor={triggerRef.current}
        open={open}
        role="dialog"
        aria-label={headerTitle}
        placement={isAr ? 'bottom-start' : 'bottom-end'}
        width={348}
        focus={null}
        onRequestClose={handleClose}
        className="!p-0 max-w-[calc(100vw-24px)]"
        style={{
          overflow: 'visible',
          borderRadius: '20px',
        }}
      >
        <div
          data-sq="panel"
          data-sq-border="solid"
          className="relative w-full bg-[var(--atr-pop)] [--sq-stroke:var(--sq-stroke-pop)] rounded-[20px] p-3.5 flex flex-col gap-1.5 text-[var(--ink)] select-none"
          style={{
            boxShadow:
              '0 18px 42px -12px rgba(23, 19, 15, 0.16), 0 4px 12px -4px rgba(23, 19, 15, 0.08)',
          }}
        >
          {/* Borderless Header — exact Home card header scale */}
          <div className="flex items-baseline justify-between gap-3 px-2.5 pt-1 pb-2">
            <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[16px] font-semibold tracking-[-0.02em] leading-[1.25] normal-case text-[var(--ink)] truncate">
              {headerTitle}
            </span>
            {hasActiveKpiFilter && (
              <button
                type="button"
                data-no-liquid="true"
                onClick={handleReset}
                className="text-[13px] font-medium leading-[1.3] text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--pri)] rounded-[6px] px-1 shrink-0"
              >
                {resetText}
              </button>
            )}
          </div>

          <div className="flex flex-col gap-1">
            {/* Primary KPI Row: Active Base (only the number colored emerald) */}
            <button
              type="button"
              data-no-liquid="true"
              aria-pressed={statusFilter === 'Active'}
              onClick={() => handlePickFilter('Active')}
              className={`w-full text-start rounded-[12px] px-2.5 py-2.5 transition-colors duration-150 cursor-pointer flex items-center justify-between gap-3 focus-visible:outline-2 focus-visible:outline-[var(--pri)] ${
                statusFilter === 'Active' ? 'bg-[var(--hover)]' : 'bg-transparent hover:bg-[var(--hover)]'
              }`}
            >
              <div className="min-w-0 flex flex-col gap-0.5">
                <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[14.5px] font-medium tracking-[-0.01em] leading-[1.35] text-[var(--ink)] truncate">
                  {isAr
                    ? `قاعدة ${membersLabel} النشطة`
                    : isFr
                    ? `Base active ${membersLower}`
                    : `Active ${membersLabel} Base`}
                </span>
                {statusFilter === 'Active' && (
                  <span className="text-[13px] font-normal leading-[1.3] text-[var(--muted)] truncate">
                    {filteredText}
                  </span>
                )}
              </div>
              <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[22px] sm:text-[24px] font-semibold tracking-[-0.02em] leading-[1.15] text-[var(--ok-fg)] tabular-nums shrink-0">
                {activeCount}
              </span>
            </button>

            {/* Secondary KPI Row: Expiring Renewal Warning (only the number colored amber) */}
            <button
              type="button"
              data-no-liquid="true"
              aria-pressed={statusFilter === 'Expiring'}
              onClick={() => handlePickFilter('Expiring')}
              className={`w-full text-start rounded-[12px] px-2.5 py-2.5 transition-colors duration-150 cursor-pointer flex items-center justify-between gap-3 focus-visible:outline-2 focus-visible:outline-[var(--pri)] ${
                statusFilter === 'Expiring' ? 'bg-[var(--hover)]' : 'bg-transparent hover:bg-[var(--hover)]'
              }`}
            >
              <div className="min-w-0 flex flex-col gap-0.5">
                <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[14.5px] font-medium tracking-[-0.01em] leading-[1.35] text-[var(--ink)] truncate">
                  {isAr
                    ? 'تنبيهات انتهاء الاشتراك'
                    : isFr
                    ? 'Alertes de renouvellement'
                    : 'Renewal Alert'}
                </span>
                {statusFilter === 'Expiring' && (
                  <span className="text-[13px] font-normal leading-[1.3] text-[var(--muted)] truncate">
                    {filteredText}
                  </span>
                )}
              </div>
              <span
                className={`[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[22px] sm:text-[24px] font-semibold tracking-[-0.02em] leading-[1.15] tabular-nums shrink-0 ${
                  hasWarning ? 'text-[var(--warn-fg)]' : 'text-[var(--muted)]'
                }`}
              >
                {expiringCount}
              </span>
            </button>

            {/* Compact Status Split: Frozen & Expired (only the numbers colored) */}
            <div className="grid grid-cols-2 gap-1 pt-0.5">
              <button
                type="button"
                data-no-liquid="true"
                aria-pressed={statusFilter === 'Frozen'}
                onClick={() => handlePickFilter('Frozen')}
                className={`rounded-[12px] px-2.5 py-2 text-start transition-colors duration-150 cursor-pointer flex items-center justify-between gap-2 focus-visible:outline-2 focus-visible:outline-[var(--pri)] ${
                  statusFilter === 'Frozen' ? 'bg-[var(--hover)]' : 'bg-transparent hover:bg-[var(--hover)]'
                }`}
              >
                <div className="min-w-0 flex flex-col gap-0.5">
                  <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13.5px] font-medium tracking-[-0.01em] leading-[1.35] text-[var(--ink)] truncate">
                    {isAr ? 'مجمّد' : isFr ? 'Gelés' : 'Frozen'}
                  </span>
                  {statusFilter === 'Frozen' && (
                    <span className="text-[13px] font-normal leading-[1.3] text-[var(--muted)]">
                      {filteredText}
                    </span>
                  )}
                </div>
                <span
                  className={`[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[22px] font-semibold tracking-[-0.02em] leading-[1.15] tabular-nums shrink-0 ${
                    frozenCount > 0 ? 'text-[var(--info-fg)]' : 'text-[var(--muted)]'
                  }`}
                >
                  {frozenCount}
                </span>
              </button>

              <button
                type="button"
                data-no-liquid="true"
                aria-pressed={statusFilter === 'Expired'}
                onClick={() => handlePickFilter('Expired')}
                className={`rounded-[12px] px-2.5 py-2 text-start transition-colors duration-150 cursor-pointer flex items-center justify-between gap-2 focus-visible:outline-2 focus-visible:outline-[var(--pri)] ${
                  statusFilter === 'Expired' ? 'bg-[var(--hover)]' : 'bg-transparent hover:bg-[var(--hover)]'
                }`}
              >
                <div className="min-w-0 flex flex-col gap-0.5">
                  <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13.5px] font-medium tracking-[-0.01em] leading-[1.35] text-[var(--ink)] truncate">
                    {isAr ? 'منتهي' : isFr ? 'Expirés' : 'Expired'}
                  </span>
                  {statusFilter === 'Expired' && (
                    <span className="text-[13px] font-normal leading-[1.3] text-[var(--muted)]">
                      {filteredText}
                    </span>
                  )}
                </div>
                <span
                  className={`[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[22px] font-semibold tracking-[-0.02em] leading-[1.15] tabular-nums shrink-0 ${
                    expiredCount > 0 ? 'text-[var(--danger-fg)]' : 'text-[var(--muted)]'
                  }`}
                >
                  {expiredCount}
                </span>
              </button>
            </div>
          </div>

          {/* Summary Footer: Monthly Inflow */}
          <div className="px-2.5 pt-2.5 pb-1 flex items-center justify-between gap-3">
            <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[14px] font-semibold tracking-[-0.01em] leading-[1.3] text-[var(--ink)] truncate">
              {isAr
                ? 'الوافدون الجدد شهرياً'
                : isFr
                ? 'Adhésions du mois'
                : 'Monthly Inflow'}
            </span>
            <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[22px] font-semibold tracking-[-0.02em] leading-[1.15] text-[var(--brand-text)] dark:text-[var(--brand-on-dark)] tabular-nums shrink-0">
              +{monthlyInflowCount}
            </span>
          </div>
        </div>
      </LivePopoverPanel>
    </>
  );
});

MemberKpisDropdown.displayName = 'MemberKpisDropdown';
