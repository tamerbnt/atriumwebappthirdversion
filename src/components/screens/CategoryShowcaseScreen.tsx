import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { BusinessCategory, SupportedLanguage } from '../../types/index';
import { CATEGORY_EMBLEM_SPECS } from '../../guide/emblems/v7NativeEmblems';
import { CATEGORY_SECTOR_CONTEXT } from '../screens/settings/moduleCatalogContext';
import {
  CORE_MODULE_DEFS_BY_CATEGORY,
  getConfigurableModulesForCategory,
} from '../../utils/categoryCapabilities';
import { FULL_16_VERTICAL_CATALOG } from '../../utils/businessMapping';
import { isTradeComingSoon } from '../../utils/tradePresets';
import { AtriumButton } from '../ui/AtriumButton';
import {
  CATEGORY_SHOWCASE_META,
  getCategoryShowcaseLqip,
  isCategoryPhotoDecoded,
  preloadCategoryShowcasePhoto,
} from '../auth/categoryShowcaseAssets';

const ALL_CATEGORIES = Object.keys(CATEGORY_SHOWCASE_META) as BusinessCategory[];

export interface CategoryShowcaseScreenProps {
  isOpen: boolean;
  onClose: () => void;
  onExited?: () => void;
  category: BusinessCategory | null;
  categoriesOrder?: ReadonlyArray<BusinessCategory>;
  isSelectedCategory?: boolean;
  isRecommendedCategory?: boolean;
  onChangeCategory?: (category: BusinessCategory) => void;
  onSelectAndContinue: (category: BusinessCategory) => void;
  language: SupportedLanguage;
}

const OBSIDIAN = '#100D0B';

export const CategoryShowcaseScreen: React.FC<CategoryShowcaseScreenProps> = ({
  isOpen,
  onClose,
  onExited,
  category,
  categoriesOrder,
  isSelectedCategory = false,
  onChangeCategory,
  onSelectAndContinue,
  language,
}) => {
  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const heroImgRef = useRef<HTMLImageElement | null>(null);
  const [loadedSrcs, setLoadedSrcs] = useState<Record<string, boolean>>({});
  const [failedSrcs, setFailedSrcs] = useState<Record<string, boolean>>({});
  const retainedCategoryRef = useRef<BusinessCategory | null>(category);

  if (isOpen && category) {
    retainedCategoryRef.current = category;
  }
  const activeCategory = isOpen ? category : retainedCategoryRef.current;

  const order = useMemo(
    () => (categoriesOrder && categoriesOrder.length > 0 ? categoriesOrder : ALL_CATEGORIES),
    [categoriesOrder]
  );

  const currentIdx = activeCategory ? order.indexOf(activeCategory) : -1;
  const prevCategory =
    order.length > 1 && currentIdx >= 0
      ? order[(currentIdx - 1 + order.length) % order.length]
      : null;
  const nextCategory =
    order.length > 1 && currentIdx >= 0
      ? order[(currentIdx + 1) % order.length]
      : null;

  // Lock background scroll while full-screen showcase is open
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Preload adjacent photos so Prev/Next transitions feel instantaneous
  useEffect(() => {
    if (!isOpen) return;
    if (prevCategory) preloadCategoryShowcasePhoto(prevCategory);
    if (nextCategory) preloadCategoryShowcasePhoto(nextCategory);
  }, [isOpen, prevCategory, nextCategory]);

  // Reset scroll cleanly when switching categories
  useEffect(() => {
    if (isOpen && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [isOpen, activeCategory]);

  const handleBrowse = useCallback(
    (target: BusinessCategory | null) => {
      if (!target || !onChangeCategory) return;
      onChangeCategory(target);
    },
    [onChangeCategory]
  );

  // Keyboard shortcuts: Esc closes, Left/Right arrows step across categories
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (!onChangeCategory) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleBrowse(isAr ? prevCategory : nextCategory);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleBrowse(isAr ? nextCategory : prevCategory);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, isAr, prevCategory, nextCategory, onClose, onChangeCategory, handleBrowse]);

  const details = useMemo(() => {
    if (!activeCategory) return null;
    const emblemSpec = CATEGORY_EMBLEM_SPECS[activeCategory];
    const sectorContext = CATEGORY_SECTOR_CONTEXT[activeCategory];
    const showcaseMeta = CATEGORY_SHOWCASE_META[activeCategory];
    const coreModules = CORE_MODULE_DEFS_BY_CATEGORY[activeCategory] || [];
    const configurable = getConfigurableModulesForCategory(activeCategory);
    const addonModules = [
      ...configurable.verticalPacks,
      ...configurable.crossApp,
      ...configurable.channels,
    ];
    const supportedTrades = FULL_16_VERTICAL_CATALOG.filter(
      (t) => t.category === activeCategory
    );

    return {
      emblemSpec,
      sectorContext,
      showcaseMeta,
      coreModules,
      addonModules,
      supportedTrades,
    };
  }, [activeCategory]);

  const title = details
    ? details.sectorContext.title[language] || details.sectorContext.title.en
    : '';
  const promiseLine = details
    ? details.showcaseMeta.promise[language] || details.showcaseMeta.promise.en
    : '';
  const photoUrl = details?.showcaseMeta.imageUrl;
  const lqipUrl = activeCategory ? getCategoryShowcaseLqip(activeCategory) : undefined;
  const hasPhoto = Boolean(photoUrl && !failedSrcs[photoUrl]);
  const isDecodedCached = Boolean(activeCategory && isCategoryPhotoDecoded(activeCategory));
  const isPhotoLoaded = Boolean(photoUrl && (loadedSrcs[photoUrl] || isDecodedCached));

  // Synchronously detect already-cached/complete hero images on mount or category switch (zero flash)
  useLayoutEffect(() => {
    if (!isOpen || !photoUrl) return;
    const el = heroImgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoadedSrcs((prev) => (prev[photoUrl] ? prev : { ...prev, [photoUrl]: true }));
    }
  }, [isOpen, photoUrl, activeCategory]);

  const backLabel = isAr ? 'رجوع' : isFr ? 'Retour' : 'Back';
  const closeLabel = isAr ? 'إغلاق' : isFr ? 'Fermer' : 'Close';
  const includedHeading = isAr
    ? 'المتضمن'
    : isFr
    ? 'Inclus'
    : 'What’s included';
  const optionalHeading = isAr
    ? 'إضافات مرنة'
    : isFr
    ? 'Options'
    : 'Optional';
  const builtForHeading = isAr
    ? 'مُصمّم لـ'
    : isFr
    ? 'Pensé pour'
    : 'Built for';
  const ctaLabel = isSelectedCategory
    ? isAr
      ? 'اعتماد والمتابعة'
      : isFr
      ? 'Confirmer et continuer'
      : 'Confirm & Continue'
    : isAr
    ? 'اختيار والمتابعة'
    : isFr
    ? 'Choisir et continuer'
    : 'Choose & Continue';

  const showcaseNode = (
    <AnimatePresence onExitComplete={onExited}>
      {isOpen && activeCategory && details && (
        <motion.div
          key="category-showcase-screen"
          ref={scrollContainerRef}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          data-testid="category-showcase-screen"
          data-category={activeCategory}
          data-pal="default"
          data-theme="dark"
          data-mode="dark"
          dir={isAr ? 'rtl' : 'ltr'}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 14 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[9960] overflow-y-auto overflow-x-hidden bg-[#100D0B] text-[#FAF5F0]"
        >
          {/* Floating Minimal Chrome */}
          <div className="fixed top-4 start-4 sm:top-6 sm:start-6 z-40">
            <button
              type="button"
              data-no-liquid="true"
              data-testid="category-showcase-back-btn"
              onClick={onClose}
              className="h-10 px-4 rounded-full inline-flex items-center gap-1.5 text-[14px] font-medium text-[#FAF5F0]/85 hover:text-[#FAF5F0] bg-[#100D0B]/65 hover:bg-white/12 border border-white/12 backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
            >
              <ChevronLeft
                size={16}
                strokeWidth={2}
                aria-hidden="true"
                className={isAr ? 'rotate-180' : ''}
              />
              <span>{backLabel}</span>
            </button>
          </div>

          <div className="fixed top-4 end-4 sm:top-6 sm:end-6 z-40">
            <button
              type="button"
              data-no-liquid="true"
              aria-label={closeLabel}
              title={`${closeLabel} (Esc)`}
              onClick={onClose}
              className="w-10 h-10 rounded-full grid place-items-center text-[#FAF5F0]/80 hover:text-[#FAF5F0] bg-[#100D0B]/65 hover:bg-white/12 border border-white/12 backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
            >
              <X size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          {/* 1. Full-Bleed Apple-Style Photographic Hero */}
          <header className="relative w-full h-[64svh] min-h-[420px] max-h-[680px] overflow-hidden bg-[#100D0B]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeCategory}
                initial={{ opacity: 0, scale: 1.02 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 w-full h-full"
              >
                {/* Instant blurred WebP LQIP placeholder (never flashes legacy SVG artwork) */}
                {(!hasPhoto || !isPhotoLoaded) && (
                  lqipUrl && hasPhoto ? (
                    <img
                      src={lqipUrl}
                      alt=""
                      aria-hidden="true"
                      style={{
                        objectPosition: details.showcaseMeta.objectPosition || '50% 25%',
                      }}
                      className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl pointer-events-none"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      style={{
                        background: `radial-gradient(ellipse 80% 70% at 50% 35%, ${details.emblemSpec.accentHex}2e 0%, #100D0B 72%)`,
                      }}
                    />
                  )
                )}

                {hasPhoto && photoUrl && (
                  <img
                    ref={heroImgRef}
                    src={photoUrl}
                    alt={title}
                    referrerPolicy="no-referrer"
                    decoding="sync"
                    fetchPriority="high"
                    onLoad={() =>
                      setLoadedSrcs((prev) =>
                        prev[photoUrl] ? prev : { ...prev, [photoUrl]: true }
                      )
                    }
                    onError={() =>
                      setFailedSrcs((prev) =>
                        prev[photoUrl] ? prev : { ...prev, [photoUrl]: true }
                      )
                    }
                    style={{
                      objectPosition: details.showcaseMeta.objectPosition || '50% 25%',
                    }}
                    className={`absolute inset-0 w-full h-full object-cover ${
                      isPhotoLoaded ? 'opacity-100' : 'opacity-0 transition-opacity duration-200'
                    }`}
                  />
                )}
              </motion.div>
            </AnimatePresence>

            {/* Subtle Edge Vignette */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 88% 72% at 50% 42%, rgba(16,13,11,0) 42%, rgba(16,13,11,0.55) 100%)',
              }}
            />

            {/* Top soft scrim so floating buttons always stay legible */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-28"
              style={{
                background:
                  'linear-gradient(to bottom, rgba(16,13,11,0.52) 0%, rgba(16,13,11,0) 100%)',
              }}
            />

            {/* Bottom seamless dissolve directly into #100D0B — strengthened for bright/busy photos */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[66%]"
              style={{
                background: `linear-gradient(to bottom, rgba(16,13,11,0) 0%, rgba(16,13,11,0.48) 38%, rgba(16,13,11,0.82) 72%, ${OBSIDIAN} 100%)`,
              }}
            />

            {/* Only Two Text Elements: Large Title + One Clear Promise */}
            <div className="absolute inset-x-0 bottom-0 z-10 px-6 sm:px-10 pb-10 sm:pb-12 flex flex-col items-center text-center">
              <motion.div
                key={`hero-copy-${activeCategory}`}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                className="flex flex-col items-center gap-3 max-w-3xl"
              >
                <h1 className="text-[clamp(2.1rem,4.8vw,3.85rem)] font-semibold tracking-[-0.035em] leading-[1.04] text-[#FAF5F0] drop-shadow-[0_4px_24px_rgba(0,0,0,0.85)]">
                  {title}
                </h1>
                <p className="text-[clamp(1rem,1.6vw,1.25rem)] font-normal leading-[1.45] text-[#FAF5F0]/88 max-w-[44ch] drop-shadow-[0_2px_14px_rgba(0,0,0,0.85)]">
                  {promiseLine}
                </p>
              </motion.div>
            </div>
          </header>

          {/* 2. Calm, Airy Body Sections (Zero Eyebrows, Zero Nested Box Clutter) */}
          <main className="w-full max-w-5xl mx-auto px-6 sm:px-10 pt-14 sm:pt-20 pb-20 sm:pb-24 flex flex-col gap-16 sm:gap-24">
            {/* Section A: What's Included */}
            <section
              aria-labelledby="showcase-included-heading"
              className="flex flex-col gap-8 sm:gap-10"
            >
              <h2
                id="showcase-included-heading"
                className="text-[clamp(1.35rem,2.2vw,1.75rem)] font-semibold tracking-[-0.025em] text-[#FAF5F0]"
              >
                {includedHeading}
              </h2>

              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-6">
                {details.coreModules.map((coreMod) => (
                  <li
                    key={coreMod.id}
                    className="flex items-start gap-3"
                  >
                    <span
                      aria-hidden="true"
                      className="mt-1 shrink-0"
                      style={{ color: details.emblemSpec.accentHex }}
                    >
                      <Check size={17} strokeWidth={2.5} />
                    </span>
                    <span className="text-[16px] font-medium leading-[1.4] text-[#FAF5F0]/92">
                      {coreMod.label[language] || coreMod.label.en}
                    </span>
                  </li>
                ))}
              </ul>

              {details.addonModules.length > 0 && (
                <div className="pt-10 border-t border-white/[0.08] flex flex-col gap-7">
                  <h3 className="text-[15px] font-medium text-[#FAF5F0]/55">
                    {optionalHeading}
                  </h3>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-5">
                    {details.addonModules.slice(0, 6).map((mod) => (
                      <li key={mod.id} className="flex flex-col gap-1">
                        <span className="text-[15px] font-medium text-[#FAF5F0]/86 leading-snug">
                          {mod.label[language] || mod.label.en}
                        </span>
                        <span className="text-[13px] text-[#FAF5F0]/48 leading-relaxed line-clamp-1">
                          {mod.description[language] || mod.description.en}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {/* Section B: Built For */}
            <section
              aria-labelledby="showcase-trades-heading"
              className="pt-12 sm:pt-16 border-t border-white/[0.08] flex flex-col gap-8 sm:gap-10"
            >
              <h2
                id="showcase-trades-heading"
                className="text-[clamp(1.35rem,2.2vw,1.75rem)] font-semibold tracking-[-0.025em] text-[#FAF5F0]"
              >
                {builtForHeading}
              </h2>

              <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-8 gap-y-4">
                {details.supportedTrades.map((trade) => {
                  const comingSoon = isTradeComingSoon(trade.id);
                  return (
                    <li
                      key={trade.id}
                      className={`flex items-center gap-2 min-w-0 text-[15px] leading-snug ${
                        comingSoon ? 'text-[#FAF5F0]/48' : 'text-[#FAF5F0]/84'
                      }`}
                    >
                      <span className="truncate">
                        {trade.name[language] || trade.name.en}
                      </span>
                      {comingSoon && (
                        <Clock
                          size={13}
                          strokeWidth={2}
                          aria-hidden="true"
                          className="shrink-0 opacity-70"
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          </main>

          {/* 3. Quiet Sticky Bottom Action Bar */}
          <div className="sticky bottom-0 z-30 w-full bg-[#100D0B]/82 backdrop-blur-xl border-t border-white/[0.09]">
            <div className="w-full max-w-5xl mx-auto px-6 sm:px-10 py-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                {onChangeCategory && prevCategory && nextCategory && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      data-no-liquid="true"
                      aria-label={isAr ? 'القطاع السابق' : isFr ? 'Secteur précédent' : 'Previous category'}
                      onClick={() => handleBrowse(prevCategory)}
                      className="w-9 h-9 rounded-full grid place-items-center text-[#FAF5F0]/70 hover:text-[#FAF5F0] hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
                    >
                      <ChevronLeft
                        size={17}
                        strokeWidth={2}
                        aria-hidden="true"
                        className={isAr ? 'rotate-180' : ''}
                      />
                    </button>
                    <button
                      type="button"
                      data-no-liquid="true"
                      aria-label={isAr ? 'القطاع التالي' : isFr ? 'Secteur suivant' : 'Next category'}
                      onClick={() => handleBrowse(nextCategory)}
                      className="w-9 h-9 rounded-full grid place-items-center text-[#FAF5F0]/70 hover:text-[#FAF5F0] hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
                    >
                      <ChevronRight
                        size={17}
                        strokeWidth={2}
                        aria-hidden="true"
                        className={isAr ? 'rotate-180' : ''}
                      />
                    </button>
                  </div>
                )}

                <span className="text-[15px] font-medium text-[#FAF5F0]/88 truncate hidden sm:inline">
                  {title}
                </span>
              </div>

              <AtriumButton
                type="button"
                variant="primary"
                size="md"
                data-testid="category-modal-select-btn"
                onClick={() => onSelectAndContinue(activeCategory)}
                className="flex items-center gap-2 shrink-0"
              >
                <span>{ctaLabel}</span>
                <ArrowRight
                  size={16}
                  strokeWidth={2}
                  aria-hidden="true"
                  className={isAr ? 'rotate-180' : ''}
                />
              </AtriumButton>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  // Portal out of .onboarding-backdrop--light so light-mode text overrides never darken this obsidian screen
  return typeof document !== 'undefined' ? createPortal(showcaseNode, document.body) : showcaseNode;
};
