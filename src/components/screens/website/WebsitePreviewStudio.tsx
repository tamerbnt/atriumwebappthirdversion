import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Globe, Maximize2, Minimize2, Monitor, Palette, Smartphone, Sparkles, Tablet } from 'lucide-react';
import { Button, Segmented } from '@/atrium/core';
import { ScreenPod } from '../../ui/kinetic';
import { useTabTransition } from '../../../hooks/useTabTransition';
import { TabTransitionPanel } from '../../ui/skeleton/TabTransitionPanel';
import { WebsiteStudioTabSkeleton } from '../../ui/skeleton/TabSkeletons';
import { getCategoryWebsiteTemplate } from '../../../utils/categoryContextRegistry';
import { getWebsiteStrings } from '../../../website/resources/i18n';
import { countEmptyFillableSections } from '../../../website/resources/starterContent';
import type {
  BusinessSiteRecord,
  SiteBackgroundTreatment,
  SiteCatalogItem,
  SiteSectionKind,
  WebsiteLanguage,
} from '../../../types/index';
import { SiteRenderer } from '../../../website/SiteRenderer';

export interface WebsitePreviewStudioProps {
  site: BusinessSiteRecord;
  businessName: string;
  publicSiteUrl: string;
  hasUnpublishedChanges: boolean;
  language: string;
  onInspectPreviewDrawer: (openerEl?: HTMLElement | null) => void;
  onInspectCatalogItem?: (
    item: SiteCatalogItem,
    openerEl?: HTMLElement | null
  ) => void;
  onJumpToCatalog?: (sectionKind?: SiteSectionKind, moduleId?: string) => void;
  onFillSectionSample?: (sectionKind: SiteSectionKind, moduleId: string) => void;
  onFillAllEmptySections?: () => void;
}

export const WebsitePreviewStudio: React.FC<WebsitePreviewStudioProps> = React.memo(
  ({
    site,
    businessName,
    publicSiteUrl,
    hasUnpublishedChanges,
    language,
    onJumpToCatalog,
    onFillSectionSample,
    onFillAllEmptySections,
  }) => {
    const uiLang: WebsiteLanguage =
      language === 'ar' ? 'ar' : language === 'en' ? 'en' : 'fr';
    const isAr = uiLang === 'ar';
    const isFr = uiLang === 'fr';
    const L = (en: string, fr: string, ar: string) =>
      isAr ? ar : isFr ? fr : en;
    const s = useMemo(() => getWebsiteStrings(uiLang), [uiLang]);

    const [device, setDevice] = useState<'desktop' | 'tablet' | 'mobile'>(
      'desktop'
    );
    const deviceTransition = useTabTransition(device, { kind: 'segmented' });
    const [previewLang, setPreviewLang] = useState<WebsiteLanguage>(
      site.defaultLang || 'fr'
    );
    const previewLangTransition = useTabTransition(previewLang, {
      kind: 'segmented',
    });
    const [qaMode, setQaMode] = useState<'theme' | 'wireframe'>('theme');
    const [isExpanded, setIsExpanded] = useState(false);
    const scrollViewportRef = useRef<HTMLDivElement | null>(null);
    const scaledContentRef = useRef<HTMLDivElement | null>(null);
    const overlayContainerRef = useRef<HTMLDivElement | null>(null);
    const [viewportWidth, setViewportWidth] = useState<number>(0);
    const [scaledContentHeight, setScaledContentHeight] = useState<number>(0);

    useEffect(() => {
      if (!isExpanded) return;
      const handleKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') setIsExpanded(false);
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isExpanded]);

    useEffect(() => {
      if (deviceTransition.isSwitching || previewLangTransition.isSwitching) {
        return;
      }
      const vp = scrollViewportRef.current;
      const sc = scaledContentRef.current;
      if (!vp || typeof ResizeObserver === 'undefined') return;
      const updateSizes = () => {
        setViewportWidth(vp.clientWidth || 0);
        if (sc) {
          setScaledContentHeight(sc.scrollHeight || sc.offsetHeight || 0);
        }
      };
      updateSizes();
      const ro = new ResizeObserver(updateSizes);
      ro.observe(vp);
      if (sc) ro.observe(sc);
      return () => ro.disconnect();
    }, [
      device,
      isExpanded,
      previewLang,
      site,
      deviceTransition.isSwitching,
      previewLangTransition.isSwitching,
    ]);

    const emptyFillableCount = useMemo(
      () => countEmptyFillableSections(site),
      [site]
    );

    const tpl = useMemo(
      () => getCategoryWebsiteTemplate(site.context, site.tradeVariant),
      [site.context, site.tradeVariant]
    );

    const forcedBg: SiteBackgroundTreatment | undefined =
      qaMode === 'wireframe' ? 'wireframe_qa' : undefined;

    const frameMaxWidth =
      device === 'mobile'
        ? 'max-w-[390px]'
        : device === 'tablet'
          ? 'max-w-[768px]'
          : 'max-w-full';

    const logicalWidth =
      device === 'desktop' ? 1280 : device === 'tablet' ? 768 : 390;
    const needsScale = viewportWidth > 0 && viewportWidth < logicalWidth;
    const scale = needsScale ? Math.max(0.25, viewportWidth / logicalWidth) : 1;

    const previewFrame = (
      <div
        data-sq="panel"
        data-sq-border="solid"
        className={`relative w-full ${frameMaxWidth} ${
          isExpanded ? 'h-full flex flex-col' : ''
        } transition-[max-width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] overflow-hidden bg-[var(--card)] [--sq-stroke:var(--atr-divider)]`}
      >
        {/* Browser Chrome */}
        <div className="px-4 py-2.5 flex items-center justify-between gap-3 border-b bg-[var(--panel)] border-[var(--atr-divider)] shrink-0">
          <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
            <span className="w-2 h-2 rounded-[2px] bg-[var(--muted)]/30" />
            <span className="w-2 h-2 rounded-[2px] bg-[var(--muted)]/30" />
            <span className="w-2 h-2 rounded-[2px] bg-[var(--muted)]/30" />
          </div>

          <div className="flex-1 max-w-md mx-auto px-3 py-1 rounded-[8px] border border-[var(--atr-divider)] bg-[var(--chip)] text-[var(--ink)] t-small font-medium flex items-center justify-center gap-1.5 truncate">
            <Globe style={{ color: site.draftContent.accentHex }} size={16} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />
            <span className="truncate">/s/{site.slug}</span>
            <span className="opacity-40">·</span>
            <span
              className={`t-cap font-semibold shrink-0 ${
                site.status === 'published'
                  ? 'text-[var(--ok-fg)]'
                  : site.status === 'suspended'
                    ? 'text-[var(--danger-fg)]'
                    : 'text-[var(--warn-fg)]'
              }`}
            >
              {site.status === 'published'
                ? L('Live', 'En ligne', 'منشور')
                : site.status === 'suspended'
                  ? L('Suspended', 'Suspendu', 'معلق')
                  : L('Draft', 'Brouillon', 'مسودة')}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              tone="soft"
              size="sm"
              shape="squircle"
              iconOnly
              aria-label={
                isExpanded ? s.studioCollapsePreview : s.studioExpandPreview
              }
              title={
                isExpanded ? s.studioCollapsePreview : s.studioExpandPreview
              }
              onClick={() => setIsExpanded((prev) => !prev)}
            >
              {isExpanded ? <Minimize2 size={16} strokeWidth={2} aria-hidden="true" /> : <Maximize2 size={16} strokeWidth={2} aria-hidden="true" />}
            </Button>

            <a
              href={publicSiteUrl}
              target="_blank"
              rel="noreferrer"
              className="h-7 px-2 rounded-[8px] border border-[var(--atr-divider)] bg-[var(--chip)] t-small font-semibold inline-flex items-center gap-1 hover:bg-[var(--hover)] shrink-0"
              style={{ color: site.draftContent.accentHex }}
              aria-label={publicSiteUrl}
            >
              <ExternalLink size={20} strokeWidth={1.8} aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Embedded Contained Scroll Viewport with Scaled True-Width Storefront + Overlay Portal */}
        <div
          className={`relative w-full ${
 isExpanded ? 'flex-1 min-h-0' : 'h-[720px]'
 }`}
        >
          <div
            ref={scrollViewportRef}
            className="w-full h-full overflow-y-auto overflow-x-hidden relative"
          >
            <div
              dir="ltr"
              style={
                needsScale
                  ? {
                      width: `${Math.round(logicalWidth * scale)}px`,
                      height:
                        scaledContentHeight > 0
                          ? `${Math.ceil(scaledContentHeight * scale)}px`
                          : 'auto',
                      marginInline: 'auto',
                      position: 'relative',
                      overflow: 'hidden',
                    }
                  : { width: '100%' }
              }
            >
              <div
                ref={scaledContentRef}
                style={
                  needsScale
                    ? {
                        width: `${logicalWidth}px`,
                        transform: `scale(${scale})`,
                        transformOrigin: 'top left',
                      }
                    : { width: '100%' }
                }
              >
                <SiteRenderer
                  site={site}
                  businessName={businessName}
                  lang={previewLang}
                  onLangChange={setPreviewLang}
                  scrollContainerRef={scrollViewportRef}
                  overlayContainerRef={overlayContainerRef}
                  previewDevice={device}
                  forcedBackground={forcedBg}
                  isEditorPreview={true}
                  onJumpToCatalog={onJumpToCatalog}
                  onFillSectionSample={onFillSectionSample}
                  onVerifyVoucher={async (code) => {
                    try {
                      const res = await fetch(
                        `/api/public/sites/${encodeURIComponent(site.slug)}/validate-voucher`,
                        {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ code }),
                        }
                      );
                      const data = (await res.json()) as {
                        ok?: boolean;
                        rewardKind?: string;
                        rewardValue?: number;
                        discountCentimes?: number;
                      };
                      if (!res.ok || !data?.ok) return { valid: false };
                      const discountLabel =
                        data.rewardKind === 'percent' && data.rewardValue
                          ? `(-${data.rewardValue}%)`
                          : data.discountCentimes
                            ? `(-${Math.round(data.discountCentimes / 100)} DZD)`
                            : '';
                      return { valid: true, discountLabel };
                    } catch {
                      return { valid: false };
                    }
                  }}
                  onTrackParcel={async (trackingCode, phoneLast4) => {
                    try {
                      const cleanPhone4 = String(phoneLast4 || '').replace(/\D/g, '').slice(-4);
                      const qs = new URLSearchParams({ ref: trackingCode });
                      if (cleanPhone4.length === 4) qs.set('phone4', cleanPhone4);
                      const res = await fetch(
                        `/api/public/sites/${encodeURIComponent(site.slug)}/track?${qs.toString()}`
                      );
                      const data = (await res.json()) as {
                        found?: boolean;
                        status?: string;
                        wilayaName?: string;
                        updatedAt?: string;
                      };
                      if (!res.ok || !data?.found) return { found: false };
                      const st = (data.status || '').toLowerCase();
                      const stageIndex =
                        st.includes('deliver') || st.includes('livr')
                          ? 3
                          : st.includes('transit') ||
                              st.includes('dispatch') ||
                              st.includes('route')
                            ? 2
                            : st.includes('confirm') || st.includes('pack')
                              ? 1
                              : 0;
                      return {
                        found: true,
                        stageIndex,
                        statusLabel: data.status,
                        destination: data.wilayaName,
                        updatedAt: data.updatedAt,
                      };
                    } catch {
                      return { found: false };
                    }
                  }}
                />
              </div>
            </div>
          </div>
          <div
            ref={overlayContainerRef}
            className="pointer-events-none absolute inset-0 z-30"
          />
        </div>
      </div>
    );

    return (
      <>
        <ScreenPod variant="plain">
          <div
            data-sq="panel"
            data-sq-border="solid"
            className="rounded-[var(--r-panel,24px)] sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] p-[var(--card-pad,20px)] text-[var(--ink)] flex flex-col gap-[var(--s4,16px)] min-w-0"
          >
          {/* Studio Preview Control Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="t-pod text-[var(--ink)] truncate min-w-0">
              {L(
                'Live Template Studio',
                'Aperçu en direct du modèle',
                'معاينة القالب التفاعلية'
              )}
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <Segmented
                aria-label={L(
                  'Preview Device',
                  'Format d’aperçu',
                  'حجم المعاينة'
                )}
                size="sm"
                value={device}
                onValueChange={(v) =>
                  setDevice(v as 'desktop' | 'tablet' | 'mobile')
                }
                onTransitionSettle={deviceTransition.notifySettled}
                options={[
                  {
                    value: 'desktop',
                    icon: <Monitor size={16} strokeWidth={2} aria-hidden="true" />,
                    label: L('Desktop', 'Bureau', 'حاسوب'),
                  },
                  {
                    value: 'tablet',
                    icon: <Tablet size={16} strokeWidth={2} aria-hidden="true" />,
                    label: L('Tablet', 'Tablette', 'لوحي'),
                  },
                  {
                    value: 'mobile',
                    icon: <Smartphone size={16} strokeWidth={2} aria-hidden="true" />,
                    label: L('Mobile', 'Mobile', 'هاتف'),
                  },
                ]}
              />

              <Segmented
                aria-label={L(
                  'Preview Language',
                  'Langue aperçu',
                  'لغة المعاينة'
                )}
                size="sm"
                value={previewLang}
                onValueChange={(v) => setPreviewLang(v as WebsiteLanguage)}
                onTransitionSettle={previewLangTransition.notifySettled}
                options={[
                  { value: 'fr', label: 'FR' },
                  { value: 'ar', label: 'AR' },
                  { value: 'en', label: 'EN' },
                ]}
              />

              <Button
                type="button"
                tone={qaMode === 'wireframe' ? 'accent' : 'soft'}
                size="sm"
                leading={<Palette size={16} strokeWidth={2} aria-hidden="true" />}
                onClick={() =>
                  setQaMode((prev) =>
                    prev === 'theme' ? 'wireframe' : 'theme'
                  )
                }
                title={L(
                  'Wireframe QA Mode',
                  'Mode Filaire QA',
                  'نمط المراجعة الهيكلية'
                )}
              >
                {qaMode === 'wireframe' ? 'QA' : L('Theme', 'Thème', 'المظهر')}
              </Button>

              <Button
                type="button"
                tone="soft"
                size="sm"
                leading={
                  isExpanded ? (
                    <Minimize2 size={16} strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Maximize2 size={16} strokeWidth={2} aria-hidden="true" />
                  )
                }
                onClick={() => setIsExpanded((prev) => !prev)}
              >
                {isExpanded ? s.studioCollapsePreview : s.studioExpandPreview}
              </Button>
            </div>
          </div>

          {emptyFillableCount > 0 && onFillAllEmptySections && (
            <div
              className="px-3.5 py-2.5 rounded-[14px] bg-[var(--hover)]/65 flex flex-wrap items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2 t-small text-[var(--ink)] min-w-0">
                <span className="inline-flex items-center justify-center shrink-0 text-[var(--brand-text)]"><Sparkles size={20} strokeWidth={1.8} aria-hidden="true" className="shrink-0" /></span>
                <span className="font-medium">
                  {emptyFillableCount} {s.hiddenSectionsNotice}
                </span>
              </div>
              <Button
                type="button"
                tone="accent"
                size="sm"
                leading={<Sparkles size={16} strokeWidth={2} aria-hidden="true" />}
                onClick={onFillAllEmptySections}
              >
                {s.fillEmptySections}
              </Button>
            </div>
          )}

          {!isExpanded && (
            <TabTransitionPanel
              isSwitching={
                deviceTransition.isSwitching ||
                previewLangTransition.isSwitching
              }
              revealKey={`${deviceTransition.revealKey}-${previewLangTransition.revealKey}`}
              skeleton={<WebsiteStudioTabSkeleton tab="design" />}
            >
              <div className="w-full flex justify-center py-1">
                {previewFrame}
              </div>
            </TabTransitionPanel>
          )}
          </div>
        </ScreenPod>

        {isExpanded &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              dir={isAr ? 'rtl' : 'ltr'}
              className="fixed inset-0 z-50 bg-[color-mix(in_srgb,var(--ink)_65%,transparent)] backdrop-blur-xs p-3 sm:p-5 flex flex-col items-center justify-center"
              role="dialog"
              aria-modal="true"
              aria-label={s.studioExpandPreview}
              onClick={(ev) => {
                if (ev.target === ev.currentTarget) setIsExpanded(false);
              }}
            >
              <div className="w-full h-full flex flex-col items-center justify-center gap-2.5 max-w-[1440px]">
                <div
                  data-sq="card"
                  data-sq-border="solid"
                  className="w-full flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[var(--panel)] [--sq-stroke:var(--atr-divider)]"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Segmented
                      aria-label={L(
                        'Preview Device',
                        'Format d’aperçu',
                        'حجم المعاينة'
                      )}
                      size="sm"
                      value={device}
                      onValueChange={(v) =>
                        setDevice(v as 'desktop' | 'tablet' | 'mobile')
                      }
                      options={[
                        {
                          value: 'desktop',
                          icon: <Monitor size={16} strokeWidth={2} aria-hidden="true" />,
                          label: L('Desktop', 'Bureau', 'حاسوب'),
                        },
                        {
                          value: 'tablet',
                          icon: <Tablet size={16} strokeWidth={2} aria-hidden="true" />,
                          label: L('Tablet', 'Tablette', 'لوحي'),
                        },
                        {
                          value: 'mobile',
                          icon: <Smartphone size={16} strokeWidth={2} aria-hidden="true" />,
                          label: L('Mobile', 'Mobile', 'هاتف'),
                        },
                      ]}
                    />
                    <Segmented
                      aria-label={L(
                        'Preview Language',
                        'Langue aperçu',
                        'لغة المعاينة'
                      )}
                      size="sm"
                      value={previewLang}
                      onValueChange={(v) =>
                        setPreviewLang(v as WebsiteLanguage)
                      }
                      options={[
                        { value: 'fr', label: 'FR' },
                        { value: 'ar', label: 'AR' },
                        { value: 'en', label: 'EN' },
                      ]}
                    />
                  </div>
                  <Button
                    type="button"
                    tone="accent"
                    size="sm"
                    leading={<Minimize2 size={16} strokeWidth={2} aria-hidden="true" />}
                    onClick={() => setIsExpanded(false)}
                  >
                    {s.studioCollapsePreview}
                  </Button>
                </div>
                <div className="w-full flex-1 min-h-0 flex justify-center">
                  {previewFrame}
                </div>
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }
);

WebsitePreviewStudio.displayName = 'WebsitePreviewStudio';
