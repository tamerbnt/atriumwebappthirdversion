import React from 'react';
import { AppTheme, SupportedLanguage } from '../../../types/index';
import { ChartLocale, ChartPreviewProvider, ChartSurface } from '@/atrium';
import { OfflineRetryBanner } from '../OfflineRetryBanner';
import { AtriumButton } from '../../ui/AtriumButton';
import { DashboardLayoutProvider, useDashboardLayout } from './DashboardLayoutContext';
import { DashboardCustomizeDrawer } from './DashboardCustomizeDrawer';
import { useTranslation } from '../../../utils/useTranslation';

const DashboardPreviewScope: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const layout = useDashboardLayout();
  return (
    <ChartPreviewProvider enabled={layout?.previewMockData ?? false}>
      {children}
    </ChartPreviewProvider>
  );
};

const DashboardHiddenEmptyNotice: React.FC = () => {
  const layout = useDashboardLayout();
  const { language } = useTranslation();

  if (!layout || layout.pods.length === 0 || layout.visiblePodCount > 0) return null;

  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const title = isAr
    ? 'جميع الأقسام مخفية'
    : isFr
    ? 'Toutes les sections sont masquées'
    : 'All sections are hidden';
  const subtitle = isAr
    ? 'أعد إظهار الأقسام أو أعد ضبط التخطيط لعرض التحليلات.'
    : isFr
    ? 'Réaffichez des sections ou réinitialisez la disposition pour consulter vos analyses.'
    : 'Show sections again or reset your layout to view analytics.';
  const resetLabel = isAr ? 'إظهار الكل' : isFr ? 'Tout afficher' : 'Show all';
  const customizeLabel = isAr ? 'تخصيص' : isFr ? 'Personnaliser' : 'Customize';

  return (
    <div
      data-sq="card"
      data-sq-border="solid"
      style={{ order: 1 }}
      className="sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] p-[var(--card-pad,20px)] flex flex-col sm:flex-row sm:items-center justify-between gap-[var(--s4,16px)]"
    >
      <div className="min-w-0 text-start">
        <div className="t-body font-semibold text-[var(--ink)]">{title}</div>
        <div className="mt-[var(--s1,4px)] t-label text-[var(--muted)]">{subtitle}</div>
      </div>
      <div className="flex items-center gap-[var(--s2,8px)] shrink-0">
        <AtriumButton variant="secondary" size="sm" onClick={layout.openCustomize}>
          {customizeLabel}
        </AtriumButton>
        <AtriumButton variant="primary" size="sm" onClick={layout.resetAll}>
          {resetLabel}
        </AtriumButton>
      </div>
    </div>
  );
};

export interface DashboardBentoFrameProps {
  theme: AppTheme;
  isRtl: boolean;
  isOffline?: boolean;
  isTimedOut?: boolean;
  isSyncing?: boolean;
  lastSyncedAt?: string | null;
  onRetry?: () => void;
  'data-testid'?: string;
  className?: string;
  calm?: boolean;
  children: React.ReactNode;
}

export const DashboardBentoFrame: React.FC<DashboardBentoFrameProps> = ({
  theme,
  isRtl,
  isOffline = false,
  isTimedOut = false,
  isSyncing = false,
  lastSyncedAt = null,
  onRetry,
  'data-testid': testId,
  className = '',
  calm = true,
  children,
}) => {
  const banner =
    isOffline || isTimedOut ? (
      <div style={calm ? { order: -20 } : undefined}>
        <OfflineRetryBanner
          isOffline={isOffline}
          isTimedOut={isTimedOut}
          isSyncing={isSyncing}
          lastSyncedAt={lastSyncedAt}
          onRetry={onRetry}
        />
      </div>
    ) : null;

  return (
    <div
      data-atrium-theme={theme === 'dark' ? 'dark' : 'light'}
      dir={isRtl ? 'rtl' : 'ltr'}
      data-testid={testId}
      className={
        calm
          ? `atr-dash-calm ax-scope flex flex-col gap-6 sm:gap-8 animate-in fade-in duration-200 text-[var(--ink)] ${className}`
          : `ax-scope flex flex-col gap-6 sm:gap-8 animate-in fade-in duration-200 ${className}`
      }
    >
      {calm ? (
        <DashboardLayoutProvider dashboardKey={testId || 'default-dashboard'}>
          <DashboardPreviewScope>
            {banner}
            {children}
          </DashboardPreviewScope>
          <DashboardHiddenEmptyNotice />
          <DashboardCustomizeDrawer />
        </DashboardLayoutProvider>
      ) : (
        <>
          {banner}
          {children}
        </>
      )}
    </div>
  );
};

export const DashboardBentoGrid: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div className={`grid grid-cols-1 md:grid-cols-6 lg:grid-cols-12 gap-[var(--s4,16px)] lg:gap-[var(--pod-gap,24px)] items-stretch ${className}`}>
    {children}
  </div>
);

export const BENTO_SPAN = {
  kpiHalf: 'col-span-1 md:col-span-3 lg:col-span-6',
  full: 'col-span-1 md:col-span-6 lg:col-span-12',
  hero8: 'col-span-1 md:col-span-6 lg:col-span-8',
  side4: 'col-span-1 md:col-span-6 lg:col-span-4',
  wide7: 'col-span-1 md:col-span-6 lg:col-span-7',
  medium5: 'col-span-1 md:col-span-6 lg:col-span-5',
  pair5Compact: 'col-span-1 md:col-span-3 lg:col-span-5',
  pair7Compact: 'col-span-1 md:col-span-3 lg:col-span-7',
  halfCompact: 'col-span-1 md:col-span-3 lg:col-span-6',
  thirdCompact: 'col-span-1 md:col-span-3 lg:col-span-4',
  thirdWideTablet: 'col-span-1 md:col-span-6 lg:col-span-4',
} as const;

export const POD_SPAN = {
  half: 'col-span-1',
  full: 'col-span-full',
  wide7: 'col-span-1 lg:col-span-7',
  side5: 'col-span-1 lg:col-span-5',
  wide8: 'col-span-1 lg:col-span-8',
  side4: 'col-span-1 lg:col-span-4',
  half12: 'col-span-1 lg:col-span-6',
} as const;

export interface DashboardPodGridProps {
  children: React.ReactNode;
  layout?: 'equal' | 'split75' | 'split84';
  className?: string;
}

export const DashboardPodGrid: React.FC<DashboardPodGridProps> = ({
  children,
  layout = 'equal',
  className = '',
}) => {
  const layoutClass =
    layout === 'equal'
      ? 'grid-cols-1 md:grid-cols-2 gap-[var(--s4,16px)] lg:gap-[var(--pod-gap,24px)]'
      : 'grid-cols-1 lg:grid-cols-12 gap-[var(--s4,16px)] lg:gap-[var(--pod-gap,24px)]';

  return <div className={`grid ${layoutClass} items-stretch ${className}`}>{children}</div>;
};

export function getInlineDarkSurface(_theme: AppTheme): ChartSurface {
  return 'auto';
}

export function getSurfaceProps(
  _theme: AppTheme,
  _featured = false
): { surface: ChartSurface; inlineDark: boolean } {
  return { surface: 'auto', inlineDark: false };
}

export function toChartLocale(language: SupportedLanguage): ChartLocale {
  return language === 'ar' ? 'ar' : language === 'fr' ? 'fr' : 'en';
}

export function localizeText(
  language: SupportedLanguage,
  fr: string,
  en: string,
  ar: string
): string {
  return language === 'ar' ? ar : language === 'fr' ? fr : en;
}
