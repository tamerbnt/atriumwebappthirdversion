import React, { useState } from 'react';
import { Search } from 'lucide-react';
import type { SiteModuleConfig } from '../../types';
import { getWebsiteStrings } from '../resources/i18n';
import { SectionShell } from './SectionShell';
import type { SiteRenderContext } from './types';

interface TrackerSectionProps {
  ctx: SiteRenderContext;
  module: SiteModuleConfig;
}

export const TrackerSection: React.FC<TrackerSectionProps> = ({ ctx, module }) => {
  const s = getWebsiteStrings(ctx.lang);
  const [code, setCode] = useState('');
  const [phone4, setPhone4] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    found: boolean;
    stageIndex?: number;
    statusLabel?: string;
    destination?: string;
    updatedAt?: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    const cleanPhone4 = phone4.replace(/\D/g, '').slice(-4);
    if (!trimmed || cleanPhone4.length !== 4 || !ctx.onTrackParcel || loading) return;
    setLoading(true);
    try {
      const res = await ctx.onTrackParcel(trimmed, cleanPhone4);
      setResult(res);
    } finally {
      setLoading(false);
    }
  };

  const activeStage = result?.found ? Math.max(0, result.stageIndex ?? 0) : -1;

  return (
    <SectionShell ctx={ctx} module={module}>
      <div className="flex flex-col gap-8">
        <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-3 max-w-2xl">
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={s.trackingInputLabel}
            aria-label={s.trackingInputLabel}
            className="flex-1 min-w-[200px] rounded-xl border px-4 py-2.5 text-sm bg-transparent"
            style={{ borderColor: 'var(--mod-line, #E4DCD5)', color: 'var(--mod-fg)' }}
          />
          <input
            type="text"
            inputMode="numeric"
            maxLength={4}
            pattern="[0-9]{4}"
            value={phone4}
            onChange={(e) => setPhone4(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder={ctx.lang === 'ar' ? 'آخر 4 أرقام الهاتف' : ctx.lang === 'en' ? 'Last 4 phone digits' : '4 derniers chiffres tél.'}
            aria-label={ctx.lang === 'ar' ? 'آخر 4 أرقام الهاتف' : ctx.lang === 'en' ? 'Last 4 phone digits' : '4 derniers chiffres tél.'}
            className="w-44 rounded-xl border px-4 py-2.5 text-sm bg-transparent"
            style={{ borderColor: 'var(--mod-line, #E4DCD5)', color: 'var(--mod-fg)' }}
          />
          <button
            type="submit"
            disabled={loading || !code.trim() || phone4.replace(/\D/g, '').length !== 4}
            className="btn b1 sm inline-flex items-center gap-2"
          >
            <Search size={16} aria-hidden="true" />
            <span>{s.trackButton}</span>
          </button>
        </form>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {s.trackStatuses.map((statusLabel, idx) => {
            const done = activeStage >= idx;
            return (
              <div key={statusLabel} className="flex flex-col gap-2 text-start">
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center border-2 font-bold text-sm"
                  style={{
                    borderColor: done ? 'var(--a)' : 'var(--mod-line, #E4DCD5)',
                    backgroundColor: done ? 'var(--a)' : 'var(--mod-card-bg, #FFFFFF)',
                    color: done ? 'var(--a-fg, #FFFFFF)' : 'var(--mod-muted, #4A443E)',
                    fontFamily: "'Barlow Condensed', sans-serif",
                  }}
                >
                  {idx + 1}
                </div>
                <span
                  className="text-xs font-semibold"
                  style={{ color: done ? 'var(--mod-fg)' : 'var(--mod-muted, #4A443E)' }}
                >
                  {statusLabel}
                </span>
              </div>
            );
          })}
        </div>

        {result && (
          <div
            className="rounded-xl border p-4 text-sm text-start max-w-xl"
            style={{
              borderColor: 'var(--mod-line, #E4DCD5)',
              backgroundColor: 'var(--mod-card-bg, #FFFFFF)',
            }}
          >
            {result.found ? (
              <div className="space-y-1">
                {result.statusLabel && <p className="font-semibold">{result.statusLabel}</p>}
                {result.destination && (
                  <p style={{ color: 'var(--mod-muted, #4A443E)' }}>{result.destination}</p>
                )}
                {result.updatedAt && (
                  <p className="text-xs opacity-70">{result.updatedAt}</p>
                )}
              </div>
            ) : (
              <p style={{ color: 'var(--mod-muted, #4A443E)' }}>{s.trackNotFound}</p>
            )}
          </div>
        )}
      </div>
    </SectionShell>
  );
};
