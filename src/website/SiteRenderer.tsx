import React from 'react';
import type {
  BusinessSiteRecord,
  SiteBackgroundTreatment,
  SiteSectionKind,
  WebsiteLanguage,
} from '../types';
import { getCategoryBlueprint } from './resources/categoryBlueprints';
import { formatMoney, getWebsiteStrings } from './resources/i18n';
import {
  ensureAccessibleAccent,
  ensureAccessibleInk,
  GLOBAL_BACKGROUND_PRESETS,
} from './resources/themePresets';

export interface SiteRendererProps {
  site: BusinessSiteRecord;
  businessName: string;
  lang: WebsiteLanguage;
  onLangChange?: (lang: WebsiteLanguage) => void;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  overlayContainerRef?: React.RefObject<HTMLElement | null>;
  previewDevice?: 'desktop' | 'tablet' | 'mobile';
  forcedBackground?: SiteBackgroundTreatment | null;
  isEditorPreview?: boolean;
  onJumpToCatalog?: (sectionKind?: SiteSectionKind, moduleId?: string) => void;
  onFillSectionSample?: (sectionKind: SiteSectionKind, moduleId: string) => void;
  onVerifyVoucher?: (code: string) => Promise<{ valid: boolean; discountLabel?: string }>;
  onSubmitInquiry?: (payload: Record<string, unknown>) => Promise<{ ok: boolean; message?: string }>;
}

export const SiteRenderer: React.FC<SiteRendererProps> = ({
  site,
  businessName,
  lang,
  forcedBackground,
}) => {
  const isAr = lang === 'ar';
  const s = getWebsiteStrings(lang);
  const blueprint = getCategoryBlueprint(site.context);
  const bgKey = forcedBackground || site.draftContent?.backgroundTreatment || blueprint.defaultBackground;
  const preset = GLOBAL_BACKGROUND_PRESETS[bgKey] || GLOBAL_BACKGROUND_PRESETS.warm_paper;
  const accent = ensureAccessibleAccent(site.draftContent?.accentHex || blueprint.accentHex, preset.surfaceBg);
  const accentFg = ensureAccessibleInk(accent);
  const catalog = (site.catalogItems || []).filter((c) => c.isVisible !== false).slice(0, 12);

  const heroTitle =
    (isAr ? site.draftContent?.heroTitleAr : site.draftContent?.heroTitleFr) ||
    businessName ||
    site.slug;
  const heroSubtitle =
    (isAr ? site.draftContent?.heroSubtitleAr : site.draftContent?.heroSubtitleFr) || '';

  return (
    <div
      data-atrium-site="true"
      dir={isAr ? 'rtl' : 'ltr'}
      style={{
        background: preset.surfaceBg,
        color: preset.fg,
        minHeight: '100%',
        fontFamily: blueprint.bodyFont,
      }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '20px 28px',
          borderBottom: `1px solid ${preset.line}`,
        }}
      >
        <strong style={{ fontSize: 18 }}>{businessName || site.slug}</strong>
        <span
          style={{
            background: accent,
            color: accentFg,
            padding: '8px 16px',
            borderRadius: 999,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {s.bookNow}
        </span>
      </header>

      <section style={{ padding: '56px 28px', maxWidth: 960, margin: '0 auto' }}>
        <h1 style={{ fontSize: 36, lineHeight: 1.15, marginBottom: 14, fontWeight: 700 }}>
          {heroTitle}
        </h1>
        {heroSubtitle && (
          <p style={{ fontSize: 16, lineHeight: 1.6, color: preset.muted, maxWidth: 640 }}>
            {heroSubtitle}
          </p>
        )}
      </section>

      {catalog.length > 0 && (
        <section
          style={{
            padding: '24px 28px 56px',
            maxWidth: 960,
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
            gap: 16,
          }}
        >
          {catalog.map((item) => (
            <div
              key={item.id}
              style={{
                background: preset.cardBg,
                border: `1px solid ${preset.line}`,
                borderRadius: 12,
                padding: 16,
              }}
            >
              <div style={{ fontWeight: 600, marginBottom: 6 }}>
                {isAr ? item.titleAr || item.titleFr : item.titleFr}
              </div>
              <div style={{ color: accent, fontWeight: 600, fontSize: 14 }}>
                {item.priceOnRequest
                  ? s.requestQuote
                  : formatMoney(Math.round((item.priceCentimes || 0) / 100), item.currency || 'DZD', lang)}
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
};
