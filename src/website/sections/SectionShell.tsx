import React from 'react';
import type { BusinessCategory, SiteModuleConfig, WebsiteLanguage } from '../../types';
import { generateCardMotifSvg } from '../illustrations/generator';
import { getWebsiteStrings } from '../resources/i18n';
import { resolveModuleSurface } from '../resources/themePresets';
import type { SiteRenderContext } from './types';
import { pickModuleHeader } from './types';

interface SectionShellProps {
  ctx: SiteRenderContext;
  module: SiteModuleConfig;
  children: React.ReactNode;
  hideHeader?: boolean;
  className?: string;
}

export const SectionShell: React.FC<SectionShellProps> = ({
  ctx,
  module,
  children,
  hideHeader = false,
  className = '',
}) => {
  const surface = resolveModuleSurface(
    ctx.globalBackground,
    module.backgroundStyle,
    ctx.accentHex
  );
  const hdr = pickModuleHeader(module, ctx.lang);
  const isCompact = module.density === 'compact';

  const cssVars = {
    '--mod-bg': surface.bg,
    '--mod-card-bg': surface.cardBg,
    '--mod-fg': surface.fg,
    '--mod-muted': surface.muted,
    '--mod-line': surface.line,
    '--a': surface.accent,
    '--a-fg': surface.accentFg,
  } as React.CSSProperties;

  return (
    <section
      id={module.id}
      data-section-kind={module.kind}
      data-density={module.density || 'comfortable'}
      data-bg-style={module.backgroundStyle || 'inherit'}
      className={`w-full transition-colors ${className}`}
      style={{
        ...cssVars,
        background: surface.backgroundCss || surface.bg,
        color: surface.fg,
        borderTop: `1px solid ${surface.line}`,
      }}
    >
      <div className={`atr-pad ${isCompact ? 'compact' : ''}`}>
        {!hideHeader && (hdr.eyebrow || hdr.heading) && (
          <header className="mb-8 flex flex-col gap-2 text-start">
            {hdr.eyebrow && <span className="atr-cap">{hdr.eyebrow}</span>}
            {hdr.heading && <h2 className="atr-sec-title">{hdr.heading}</h2>}
            {hdr.subtitle && (
              <p
                className="max-w-2xl text-[15px] leading-relaxed"
                style={{ color: surface.muted }}
              >
                {hdr.subtitle}
              </p>
            )}
          </header>
        )}
        {children}
      </div>
    </section>
  );
};

export interface EmptyNoticeEditorOptions {
  category?: BusinessCategory;
  accentHex?: string;
  onAddFirst?: () => void;
  onFillSample?: () => void;
}

export function renderEmptyNotice(
  lang: WebsiteLanguage,
  message: string,
  editorOpts?: EmptyNoticeEditorOptions
) {
  const s = getWebsiteStrings(lang);
  const previewSvg = editorOpts
    ? generateCardMotifSvg(0, editorOpts.accentHex || '#E8643F')
    : '';

  return (
    <div
      data-empty-section="true"
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="rounded-[12px] border border-dashed px-5 py-8 text-center text-sm flex flex-col items-center gap-3"
      style={{ borderColor: 'var(--mod-line, #E4DCD5)' }}
    >
      {previewSvg && (
        <div
          className="art w-14 h-14 rounded-[12px] overflow-hidden bg-[#0E0B0A] opacity-90"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: previewSvg }}
        />
      )}
      <p className="opacity-85 max-w-md font-medium">{message}</p>
      {editorOpts && (
        <div className="flex flex-col items-center gap-1.5 max-w-md">
          <span
            className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-sm border"
            style={{
              borderColor: 'rgba(217, 119, 6, 0.45)',
              color: '#B45309',
              backgroundColor: 'rgba(245, 158, 11, 0.1)',
            }}
          >
            {lang === 'ar'
              ? 'مخفي في الموقع المباشر حتى تتم الإضافة والنشر'
              : lang === 'en'
                ? 'Hidden on live site until populated & published'
                : 'Masqué sur le site réel jusqu’à remplissage et publication'}
          </span>
          <p className="text-xs opacity-65">{s.emptySectionHint}</p>
        </div>
      )}
      {(editorOpts?.onFillSample || editorOpts?.onAddFirst) && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {editorOpts.onFillSample && (
            <button
              type="button"
              onClick={editorOpts.onFillSample}
              className="btn b1 sm"
            >
              {s.fillSectionSample}
            </button>
          )}
          {editorOpts.onAddFirst && (
            <button
              type="button"
              onClick={editorOpts.onAddFirst}
              className={editorOpts.onFillSample ? 'btn gh sm' : 'btn b1 sm'}
            >
              {s.addFirstItem}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
