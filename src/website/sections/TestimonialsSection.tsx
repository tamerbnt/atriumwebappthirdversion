import React from 'react';
import type { SiteModuleConfig } from '../../types';
import { RevealItem } from '../motion/RevealObserver';
import { getWebsiteStrings } from '../resources/i18n';
import { renderEmptyNotice, SectionShell } from './SectionShell';
import type { SiteRenderContext } from './types';

interface TestimonialEntry {
  quote: string;
  author: string;
}

interface TestimonialsSectionProps {
  ctx: SiteRenderContext;
  module: SiteModuleConfig;
}

export const TestimonialsSection: React.FC<TestimonialsSectionProps> = ({
  ctx,
  module,
}) => {
  const s = getWebsiteStrings(ctx.lang);
  const raw = ctx.customSections.testimonials;
  const items: TestimonialEntry[] = Array.isArray(raw)
    ? (raw as TestimonialEntry[]).filter((t) => t && t.quote)
    : [];

  if (items.length === 0) {
    return (
      <SectionShell ctx={ctx} module={module}>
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

  return (
    <SectionShell ctx={ctx} module={module}>
      <div className="atr-g3" style={{ gap: '28px' }}>
        {items.slice(0, 6).map((item, idx) => (
          <RevealItem key={`${item.author}-${idx}`} staggerIndex={idx}>
            <blockquote className="m-0 flex h-full flex-col justify-between gap-4 text-start">
              <p className="text-[15.5px] leading-relaxed">“{item.quote}”</p>
              <footer
                className="text-xs font-bold uppercase tracking-[0.08em]"
                style={{ color: 'var(--a)' }}
              >
                — {item.author}
              </footer>
            </blockquote>
          </RevealItem>
        ))}
      </div>
    </SectionShell>
  );
};
