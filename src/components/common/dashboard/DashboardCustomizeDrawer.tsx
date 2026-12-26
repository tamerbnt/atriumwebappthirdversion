import React, { useEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, RotateCcw, X } from 'lucide-react';
import { Toggle } from '@/atrium/core';
import { AtriumButton } from '../../ui/AtriumButton';
import { useTranslation } from '../../../utils/useTranslation';
import { useDashboardLayout } from './DashboardLayoutContext';

export const DashboardCustomizeDrawer: React.FC = () => {
  const { language, isRtl } = useTranslation();
  const layout = useDashboardLayout();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const isOpen = layout?.isCustomizeOpen ?? false;
  const onClose = layout?.closeCustomize;

  useEffect(() => {
    if (!isOpen || !onClose) return;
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

  if (!layout || !isOpen) return null;

  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const L = (en: string, fr: string, ar: string) => (isAr ? ar : isFr ? fr : en);

  const { pods, togglePodVisibility, movePod, resetAll, closeCustomize } = layout;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={L('Customize analytics', "Personnaliser l'analytique", 'تخصيص التحليلات')}
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      {/* Calm frosted backdrop */}
      <button
        type="button"
        aria-label={L('Close customization', 'Fermer la personnalisation', 'إغلاق التخصيص')}
        onClick={closeCustomize}
        className="fixed inset-0 bg-black/25 dark:bg-black/55 backdrop-blur-[2px] transition-opacity cursor-default"
      />

      {/* Slide-over panel */}
      <aside className="relative z-10 w-full max-w-[440px] h-full bg-[var(--panel)] border-s border-[var(--line)] shadow-[0_24px_64px_rgba(15,15,20,0.18)] flex flex-col animate-in slide-in-from-end duration-200">
        {/* Header */}
        <header className="flex items-start justify-between gap-[var(--s4,16px)] px-[var(--s6,24px)] pt-[var(--s6,24px)] pb-[var(--s4,16px)] shrink-0">
          <div className="min-w-0 text-start">
            <h2 className="t-dialog text-[var(--ink)]">
              {L('Customize analytics', "Personnaliser l'analytique", 'تخصيص التحليلات')}
            </h2>
            <p className="mt-[var(--s1,4px)] t-label text-[var(--muted)]">
              {L(
                'Show, hide, and reorder sections. Card timeframe filters are remembered automatically.',
                'Affichez, masquez et réorganisez les sections. Les périodes choisies sont mémorisées automatiquement.',
                'أظهر أو أخفِ أو أعد ترتيب الأقسام. يتم حفظ الفترات الزمنية المختارة تلقائياً.'
              )}
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={closeCustomize}
            aria-label={L('Close', 'Fermer', 'إغلاق')}
            className="w-9 h-9 rounded-full inline-flex items-center justify-center shrink-0 text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer"
          >
            <X size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </header>

        {/* Pod list */}
        <div className="flex-1 overflow-y-auto px-[var(--s6,24px)] py-[var(--s2,8px)] flex flex-col gap-[var(--s3,12px)]">
          <div className="t-cap text-[var(--muted)] text-start">
            {L('Sections', 'Sections', 'الأقسام')}
          </div>

          {pods.length === 0 ? (
            <div
              data-sq="card"
              data-sq-border="solid"
              className="sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] p-[var(--card-pad,20px)] t-label text-[var(--muted)] text-start"
            >
              {L(
                'No sections available on this screen yet.',
                "Aucune section disponible sur cet écran pour l'instant.",
                'لا توجد أقسام متاحة على هذه الشاشة بعد.'
              )}
            </div>
          ) : (
            <ul className="flex flex-col gap-[var(--s2,8px)]">
              {pods.map((pod, idx) => {
                const isFirst = idx === 0;
                const isLast = idx === pods.length - 1;
                const isVisible = !pod.hidden;
                return (
                  <li
                    key={pod.id}
                    data-sq="card"
                    data-sq-border="solid"
                    className={`sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] px-[var(--s4,16px)] py-[var(--s3,12px)] flex items-center justify-between gap-[var(--s3,12px)] transition-opacity ${
                      isVisible ? 'opacity-100' : 'opacity-65'
                    }`}
                  >
                    <div className="min-w-0 flex-1 text-start">
                      <span className="t-body font-medium text-[var(--ink)] block truncate">
                        {pod.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-[var(--s2,8px)] shrink-0">
                      <div className="flex items-center gap-[var(--s1,4px)]">
                        <button
                          type="button"
                          disabled={isFirst}
                          onClick={() => movePod(pod.id, 'up')}
                          aria-label={L(
                            `Move ${pod.title} up`,
                            `Monter ${pod.title}`,
                            `تحريك ${pod.title} للأعلى`
                          )}
                          title={L('Move up', 'Monter', 'تحريك للأعلى')}
                          className="w-8 h-8 rounded-[10px] inline-flex items-center justify-center text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          <ArrowUp size={15} strokeWidth={1.8} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={isLast}
                          onClick={() => movePod(pod.id, 'down')}
                          aria-label={L(
                            `Move ${pod.title} down`,
                            `Descendre ${pod.title}`,
                            `تحريك ${pod.title} للأسفل`
                          )}
                          title={L('Move down', 'Descendre', 'تحريك للأسفل')}
                          className="w-8 h-8 rounded-[10px] inline-flex items-center justify-center text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          <ArrowDown size={15} strokeWidth={1.8} aria-hidden="true" />
                        </button>
                      </div>

                      <Toggle
                        checked={isVisible}
                        onCheckedChange={() => togglePodVisibility(pod.id)}
                        aria-label={L(
                          `${isVisible ? 'Hide' : 'Show'} ${pod.title}`,
                          `${isVisible ? 'Masquer' : 'Afficher'} ${pod.title}`,
                          `${isVisible ? 'إخفاء' : 'إظهار'} ${pod.title}`
                        )}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer */}
        <footer className="px-[var(--s6,24px)] py-[var(--s4,16px)] flex items-center justify-between gap-[var(--s3,12px)] shrink-0">
          <AtriumButton
            variant="secondary"
            size="sm"
            icon={<RotateCcw size={15} strokeWidth={1.8} aria-hidden="true" />}
            onClick={resetAll}
          >
            {L('Reset to defaults', 'Réinitialiser', 'إعادة الضبط')}
          </AtriumButton>
          <AtriumButton
            variant="primary"
            size="sm"
            onClick={closeCustomize}
          >
            {L('Done', 'Terminé', 'تم')}
          </AtriumButton>
        </footer>
      </aside>
    </div>
  );
};
