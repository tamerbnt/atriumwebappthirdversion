import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Download, Loader2, SlidersHorizontal } from 'lucide-react';
import { showToast } from '../../../services/store';
import { useTranslation } from '../../../utils/useTranslation';
import { resolveScreenTitle } from '../../../utils/screenTitles';
import { AtriumButton } from '../../ui/AtriumButton';
import { useDashboardLayout } from './DashboardLayoutContext';

export interface DashboardHeaderProps {
  title?: string;
  subtitle?: string;
  categoryName?: string;
  onAddMember?: () => void;
  addMemberLabel?: string;
  onRefreshDemoData?: () => void;
  onResetDemoData?: () => void;
  onExportReport?: () => void;
  exportFileName?: string;
  extraActions?: React.ReactNode;
}

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  title,
  onExportReport,
  extraActions,
}) => {
  const { language } = useTranslation();
  const layout = useDashboardLayout();
  const [exportStatus, setExportStatus] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const displayTitle =
    title || resolveScreenTitle('membership_session', 'dashboard', language);

  const exportLabels = {
    idle: language === 'ar' ? 'تصدير' : language === 'fr' ? 'Exporter' : 'Export',
    busy:
      language === 'ar'
        ? 'جاري التصدير...'
        : language === 'fr'
        ? 'Exportation...'
        : 'Exporting...',
    done: language === 'ar' ? 'تم التصدير' : language === 'fr' ? 'Exporté' : 'Exported',
    error: language === 'ar' ? 'فشل التصدير' : language === 'fr' ? 'Échec' : 'Export failed',
  };

  const customizeLabel =
    language === 'ar' ? 'تخصيص' : language === 'fr' ? 'Personnaliser' : 'Customize';

  const handleExport = useCallback(async () => {
    if (exportStatus === 'busy') return;
    if (timerRef.current) clearTimeout(timerRef.current);
    setExportStatus('busy');
    try {
      if (onExportReport) {
        await Promise.resolve(onExportReport());
      }
      await new Promise((r) => setTimeout(r, 320));
      if (!mountedRef.current) return;
      setExportStatus('done');
      showToast({
        type: 'info',
        title:
          language === 'ar'
            ? 'تصدير التقرير'
            : language === 'fr'
            ? 'Export Rapport'
            : 'Report Export',
        message:
          language === 'ar'
            ? 'تم إنشاء التقرير'
            : language === 'fr'
            ? 'Rapport généré'
            : 'Report generated',
      });
    } catch {
      if (!mountedRef.current) return;
      setExportStatus('error');
    }
    timerRef.current = setTimeout(() => {
      if (mountedRef.current) setExportStatus('idle');
    }, 1800);
  }, [exportStatus, onExportReport, language]);

  const exportIcon =
    exportStatus === 'busy' ? (
      <Loader2 size={18} strokeWidth={1.75} aria-hidden="true" className="animate-spin" />
    ) : exportStatus === 'done' ? (
      <Check size={18} strokeWidth={1.75} aria-hidden="true" />
    ) : exportStatus === 'error' ? (
      <AlertCircle size={18} strokeWidth={1.75} aria-hidden="true" />
    ) : (
      <Download size={18} strokeWidth={1.75} aria-hidden="true" />
    );

  return (
    <div
      style={layout ? { order: -10 } : undefined}
      className="flex flex-col xl:flex-row xl:items-center justify-between gap-[var(--s4,16px)] min-w-0 max-w-full"
    >
      <div className="min-w-0 flex-1 flex items-center text-start">
        <h1 className="t-page text-[var(--ink)] truncate">
          {displayTitle}
        </h1>
      </div>

      <div className="flex items-center gap-[10px] sm:gap-[12px] flex-wrap min-w-0 max-w-full">
        {extraActions}
        {layout && (
          <AtriumButton
            id="dash-header-customize-btn"
            variant="secondary"
            size={44}
            onClick={layout.openCustomize}
            icon={<SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden="true" />}
            aria-expanded={layout.isCustomizeOpen}
            aria-label={customizeLabel}
            className="whitespace-nowrap shrink-0 min-h-[44px] h-[44px] [--r:12px] rounded-[12px] px-[16px] gap-[8px] t-body font-medium [&_svg:not([data-sq-stroke])]:!w-[18px] [&_svg:not([data-sq-stroke])]:!h-[18px] [&_svg:not([data-sq-stroke])]:![stroke-width:1.75]"
          >
            {customizeLabel}
          </AtriumButton>
        )}
        <AtriumButton
          id="dash-header-export-btn"
          data-guide-action="dashboard-export"
          data-screen-primary-action="true"
          variant="primary"
          size={44}
          disabled={exportStatus === 'busy'}
          onClick={handleExport}
          icon={exportIcon}
          aria-label={
            exportStatus === 'idle'
              ? language === 'ar'
                ? 'تصدير التقرير'
                : language === 'fr'
                ? 'Exporter le rapport'
                : 'Export report'
              : exportLabels[exportStatus]
          }
          className="whitespace-nowrap shrink-0 min-h-[44px] h-[44px] [--r:12px] rounded-[12px] px-[20px] gap-[8px] t-body font-semibold tracking-[-0.005em] [&_svg:not([data-sq-stroke])]:!w-[18px] [&_svg:not([data-sq-stroke])]:!h-[18px] [&_svg:not([data-sq-stroke])]:![stroke-width:1.75]"
        >
          {exportLabels[exportStatus]}
        </AtriumButton>
      </div>
    </div>
  );
};
