import React from 'react';
import type { SiteModuleConfig } from '../../types';
import { CountUpStat } from '../motion/RevealObserver';
import { ensureAccessibleAccent, PDF_DARK_ANCHOR_BG } from '../resources/themePresets';
import { getWebsiteStrings } from '../resources/i18n';
import { renderEmptyNotice, SectionShell } from './SectionShell';
import type { SiteRenderContext } from './types';

interface StatEntry {
  num: number;
  suffix?: string;
  label: string;
}

interface StatsBandSectionProps {
  ctx: SiteRenderContext;
  module: SiteModuleConfig;
}

export const StatsBandSection: React.FC<StatsBandSectionProps> = ({
  ctx,
  module,
}) => {
  const s = getWebsiteStrings(ctx.lang);
  const raw = Array.isArray(ctx.customSections.stats)
    ? (ctx.customSections.stats as StatEntry[])
    : [];

  if (raw.length === 0) {
    return (
      <SectionShell ctx={ctx} module={module} hideHeader>
        {renderEmptyNotice(
          ctx.lang,
          s.emptySection,
          ctx.isEditorPreview
            ? {
                category: ctx.category,
                accentHex: ctx.accentHex,
                onAddFirst: () => ctx.onJumpToCatalog?.(module.kind, module.id),
                onFillSample: ctx.onFillSectionSample
                  ? () => ctx.onFillSectionSample?.(module.kind, module.id)
                  : undefined,
              }
            : undefined
        )}
      </SectionShell>
    );
  }

  const statAccent = ensureAccessibleAccent(ctx.accentHex, PDF_DARK_ANCHOR_BG);

  return (
    <SectionShell ctx={ctx} module={module} hideHeader>
      <div
        className="sts2 space-y-6"
        style={{ ['--a' as string]: statAccent }}
      >
        <div className="atr-cq-g4" style={{ gap: '28px' }}>
          {raw.slice(0, 4).map((stat, idx) => (
            <CountUpStat
              key={`${stat.label}-${idx}`}
              target={stat.num}
              suffix={stat.suffix}
              label={stat.label}
            />
          ))}
        </div>

        <svg
          className="ld2"
          viewBox="0 0 1200 44"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            id="lp"
            d="M 8 22 C 210 6, 390 38, 600 22 C 810 6, 990 38, 1192 22"
          />
        </svg>
      </div>
    </SectionShell>
  );
};
