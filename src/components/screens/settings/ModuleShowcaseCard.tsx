import React from 'react';
import { Lock } from 'lucide-react';
import type { BusinessCategory, SupportedLanguage } from '../../../types/index';
import type { ModuleCardContext } from './moduleCatalogContext';
import { LiveSwitch } from '../../ui/live/LiveSwitch';

export interface ModuleShowcaseCardProps {
  moduleId: string;
  context: ModuleCardContext;
  category: BusinessCategory;
  active: boolean;
  locked?: boolean;
  disabled?: boolean;
  infoOpen: boolean;
  onToggleInfo: () => void;
  onToggleActive?: (next: boolean) => void;
  language: SupportedLanguage;
  statusText: string;
  extraMeta?: string;
  actionSlot?: React.ReactNode;
}

export const ModuleShowcaseCard: React.FC<ModuleShowcaseCardProps> = ({
  moduleId,
  context,
  active,
  locked = false,
  disabled = false,
  onToggleActive,
  language,
  statusText,
  extraMeta,
  actionSlot,
}) => {
  const isAr = language === 'ar';
  const isEn = language === 'en';
  const L = (en: string, fr: string, ar: string) => (isAr ? ar : isEn ? en : fr);

  return (
    <article
      data-module-card={moduleId}
      data-module-active={active ? 'true' : 'false'}
      data-sq="card"
      data-sq-border="solid"
      className={`group/card relative flex items-center justify-between gap-3 px-4 py-3.5 rounded-[var(--r-card,16px)] bg-[var(--card)] border border-[var(--line)] transition-colors duration-150 ${
        active || locked ? '' : 'opacity-80'
      } ${!disabled && !locked ? 'hover:bg-[var(--hover)]/45' : ''}`}
    >
      <div className="min-w-0 flex-1 flex flex-col gap-0.5 text-start">
        <h3
          className={`t-small font-semibold leading-[19px] tracking-[-0.01em] truncate ${
            active || locked ? 'text-[var(--ink)]' : 'text-[var(--ink)]/75'
          }`}
          title={context.title}
        >
          {context.title}
        </h3>
        <div className="flex items-center gap-1 min-w-0">
          <span
            className={`t-cap leading-[16px] font-medium truncate ${
              locked
                ? 'text-[var(--muted)]'
                : active
                  ? 'text-[var(--ok-fg)]'
                  : 'text-[var(--muted)]'
            }`}
          >
            {statusText}
          </span>
          {extraMeta && (
            <span className="t-cap leading-[16px] text-[var(--muted)] truncate">
              · {extraMeta}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {actionSlot}
        {locked ? (
          <span
            className="w-7 h-7 inline-flex items-center justify-center text-[var(--muted)] shrink-0"
            title={L(
              'Locked active for your sector',
              'Verrouillé actif pour votre secteur',
              'مفعّل دائماً لهذا النشاط'
            )}
          >
            <Lock size={15} strokeWidth={1.8} aria-hidden="true" />
          </span>
        ) : (
          <LiveSwitch
            size="sm"
            checked={active}
            disabled={disabled}
            aria-label={context.title}
            onCheckedChange={(val) => onToggleActive?.(val)}
          />
        )}
      </div>
    </article>
  );
};
