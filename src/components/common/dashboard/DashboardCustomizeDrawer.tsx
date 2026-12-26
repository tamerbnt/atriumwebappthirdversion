import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GripVertical, RotateCcw } from 'lucide-react';
import { Reorder, useDragControls, useReducedMotion } from 'motion/react';
import { Toggle } from '@/atrium/core';
import { Modal } from '../../ui/Modal';
import { AtriumButton } from '../../ui/AtriumButton';
import { useTranslation } from '../../../utils/useTranslation';
import { DashboardPodEntry, useDashboardLayout } from './DashboardLayoutContext';

interface SortablePodRowProps {
  pod: DashboardPodEntry;
  isFirst: boolean;
  isLast: boolean;
  isDraggingAny: boolean;
  isDraggingSelf: boolean;
  reduceMotion: boolean;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  onKeyboardMove: (id: string, direction: 'up' | 'down') => void;
  onToggleVisibility: (id: string) => void;
  L: (en: string, fr: string, ar: string) => string;
}

const SortablePodRow: React.FC<SortablePodRowProps> = ({
  pod,
  isFirst,
  isLast,
  isDraggingAny,
  isDraggingSelf,
  reduceMotion,
  onDragStart,
  onDragEnd,
  onKeyboardMove,
  onToggleVisibility,
  L,
}) => {
  const dragControls = useDragControls();
  const isVisible = !pod.hidden;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowUp' && !isFirst) {
      e.preventDefault();
      onKeyboardMove(pod.id, 'up');
    } else if (e.key === 'ArrowDown' && !isLast) {
      e.preventDefault();
      onKeyboardMove(pod.id, 'down');
    }
  };

  return (
    <Reorder.Item
      value={pod.id}
      id={pod.id}
      dragListener={false}
      dragControls={dragControls}
      layout={reduceMotion ? undefined : 'position'}
      transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 40 }}
      whileDrag={{
        scale: reduceMotion ? 1 : 1.015,
        zIndex: 30,
        boxShadow: '0 14px 36px rgba(15, 15, 20, 0.16)',
      }}
      onDragStart={() => onDragStart(pod.id)}
      onDragEnd={onDragEnd}
      data-sq="card"
      data-sq-border="solid"
      className={`relative sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] px-[var(--s3,12px)] py-[var(--s3,12px)] flex items-center justify-between gap-[var(--s3,12px)] select-none ${
        isDraggingSelf
          ? 'z-30 opacity-100 ring-1 ring-[var(--ink)]/20'
          : isVisible
          ? 'opacity-100'
          : 'opacity-60'
      } ${isDraggingAny && !isDraggingSelf ? 'pointer-events-none' : ''}`}
    >
      <div className="flex items-center gap-[var(--s2,8px)] min-w-0 flex-1">
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            dragControls.start(e);
          }}
          onKeyDown={handleKeyDown}
          aria-label={L(
            `Reorder ${pod.title}. Use up or down arrow keys to move.`,
            `Réorganiser ${pod.title}. Utilisez les flèches haut ou bas.`,
            `إعادة ترتيب ${pod.title}. استخدم أسهم الأعلى أو الأسفل.`
          )}
          title={L('Drag to reorder', 'Glisser pour réorganiser', 'اسحب لإعادة الترتيب')}
          className="w-8 h-8 rounded-[10px] inline-flex items-center justify-center shrink-0 text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-grab active:cursor-grabbing touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/30"
        >
          <GripVertical size={16} strokeWidth={1.8} aria-hidden="true" />
        </button>

        <div className="min-w-0 flex-1 text-start">
          <span className="t-body font-medium text-[var(--ink)] block truncate">
            {pod.title}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-[var(--s2,8px)] shrink-0">
        <Toggle
          checked={isVisible}
          onCheckedChange={() => onToggleVisibility(pod.id)}
          aria-label={L(
            `${isVisible ? 'Hide' : 'Show'} ${pod.title}`,
            `${isVisible ? 'Masquer' : 'Afficher'} ${pod.title}`,
            `${isVisible ? 'إخفاء' : 'إظهار'} ${pod.title}`
          )}
        />
      </div>
    </Reorder.Item>
  );
};

export const DashboardCustomizeDrawer: React.FC = () => {
  const { language, isRtl } = useTranslation();
  const layout = useDashboardLayout();
  const reduceMotion = useReducedMotion() ?? false;

  const isOpen = layout?.isCustomizeOpen ?? false;
  const pods = layout?.pods ?? [];
  const podIds = useMemo(() => pods.map((p) => p.id), [pods]);
  const podById = useMemo(() => {
    const map = new Map<string, DashboardPodEntry>();
    for (const p of pods) map.set(p.id, p);
    return map;
  }, [pods]);

  const [draftOrder, setDraftOrder] = useState<string[]>(podIds);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const preDragOrderRef = useRef<string[]>(podIds);
  const draftOrderRef = useRef<string[]>(podIds);
  const cancelledDragRef = useRef<boolean>(false);

  draftOrderRef.current = draftOrder;

  // Keep draftOrder synced with external updates when no drag is in progress
  useEffect(() => {
    if (draggingId !== null) return;
    setDraftOrder((prev) => {
      if (prev.length === podIds.length && prev.every((id, i) => id === podIds[i])) {
        return prev;
      }
      return podIds;
    });
  }, [podIds, draggingId]);

  // Cancel an active drag on Escape (Modal suppresses Escape closing while draggingId !== null)
  useEffect(() => {
    if (!isOpen || draggingId === null) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancelledDragRef.current = true;
        setDraftOrder(preDragOrderRef.current);
        setDraggingId(null);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, draggingId]);

  const handleDragStart = useCallback((id: string) => {
    cancelledDragRef.current = false;
    preDragOrderRef.current = draftOrderRef.current;
    setDraggingId(id);
  }, []);

  const handleReorder = useCallback((nextIds: string[]) => {
    if (cancelledDragRef.current) return;
    setDraftOrder(nextIds);
  }, []);

  const handleDragEnd = useCallback(() => {
    const wasCancelled = cancelledDragRef.current;
    cancelledDragRef.current = false;
    setDraggingId(null);
    if (wasCancelled) {
      setDraftOrder(preDragOrderRef.current);
      return;
    }
    const finalOrder = draftOrderRef.current;
    const changed =
      finalOrder.length === preDragOrderRef.current.length &&
      finalOrder.some((id, idx) => id !== preDragOrderRef.current[idx]);
    if (changed && layout) {
      layout.setPodOrder(finalOrder);
    }
  }, [layout]);

  const handleKeyboardMove = useCallback(
    (id: string, direction: 'up' | 'down') => {
      if (!layout) return;
      layout.movePod(id, direction);
    },
    [layout]
  );

  if (!layout) return null;

  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const L = (en: string, fr: string, ar: string) => (isAr ? ar : isFr ? fr : en);

  const {
    togglePodVisibility,
    resetAll,
    closeCustomize,
    previewMockData,
    togglePreviewMockData,
  } = layout;

  const orderedPods = draftOrder
    .map((id) => podById.get(id))
    .filter((p): p is DashboardPodEntry => Boolean(p));

  return (
    <Modal
      isOpen={isOpen}
      onClose={closeCustomize}
      title={L('Customize analytics', "Personnaliser l'analytique", 'تخصيص التحليلات')}
      maxWidth="md"
      closeOnEscape={draggingId === null}
    >
      <div
        className="atr-sw-neutral flex flex-col gap-[var(--s4,16px)]"
        dir={isRtl ? 'rtl' : 'ltr'}
      >
        <p className="t-label text-[var(--muted)] text-start">
          {L(
            'Drag sections to reorder or toggle visibility. Card timeframe filters are remembered automatically.',
            'Glissez les sections pour les réorganiser ou masquez-les. Les périodes choisies sont mémorisées automatiquement.',
            'اسحب الأقسام لإعادة ترتيبها أو تحكم في إظهارها. يتم حفظ الفترات الزمنية المختارة تلقائياً.'
          )}
        </p>

        {/* Preview sample data toggle */}
        <div
          data-sq="card"
          data-sq-border="solid"
          className="sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] px-[var(--s4,16px)] py-[var(--s3,12px)] flex items-center justify-between gap-[var(--s3,12px)]"
        >
          <div className="min-w-0 text-start">
            <div className="t-body font-medium text-[var(--ink)]">
              {L('Preview sample data', "Données d'exemple", 'بيانات تجريبية للمعاينة')}
            </div>
            <div className="mt-0.5 t-label text-[var(--muted)]">
              {L(
                'Fill cards and graphs with sample figures to preview the layout.',
                'Remplir les cartes et graphiques avec des exemples pour visualiser la mise en page.',
                'ملء البطاقات والرسوم البيانية ببيانات تجريبية لمعاينة التصميم.'
              )}
            </div>
          </div>
          <Toggle
            checked={previewMockData}
            onCheckedChange={togglePreviewMockData}
            aria-label={L(
              'Toggle sample preview data',
              "Activer les données d'exemple",
              'تفعيل البيانات التجريبية'
            )}
          />
        </div>

        {/* Sortable sections list */}
        <div className="flex flex-col gap-[var(--s2,8px)]">
          <div className="t-cap text-[var(--muted)] text-start">
            {L('Sections', 'Sections', 'الأقسام')}
          </div>

          {orderedPods.length === 0 ? (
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
            <div className="max-h-[44dvh] overflow-y-auto -mx-2 px-2 py-1">
              <Reorder.Group
                axis="y"
                values={draftOrder}
                onReorder={handleReorder}
                layoutScroll
                className="flex flex-col gap-[var(--s2,8px)] list-none p-0 m-0"
              >
                {orderedPods.map((pod, idx) => (
                  <SortablePodRow
                    key={pod.id}
                    pod={pod}
                    isFirst={idx === 0}
                    isLast={idx === orderedPods.length - 1}
                    isDraggingAny={draggingId !== null}
                    isDraggingSelf={draggingId === pod.id}
                    reduceMotion={reduceMotion}
                    onDragStart={handleDragStart}
                    onDragEnd={handleDragEnd}
                    onKeyboardMove={handleKeyboardMove}
                    onToggleVisibility={togglePodVisibility}
                    L={L}
                  />
                ))}
              </Reorder.Group>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="pt-[var(--s2,8px)] flex items-center justify-between gap-[var(--s3,12px)]">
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
        </div>
      </div>
    </Modal>
  );
};
