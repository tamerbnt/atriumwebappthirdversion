import React, { createContext, useContext } from 'react';
import type {
  AreaPoint,
  BubbleGroup,
  BubblePoint,
  BulletItem,
  ChartLocale,
  ChartState,
  ChartValueFormat,
  CohortRow,
  DonutSegment,
  DumbbellItem,
  FunnelStage,
  GaugeMetric,
  HistogramBin,
  RadarAxis,
  RankedCriterion,
  RankedItem,
  SparkPoint,
  StackedBucket,
  StackedSeries,
  TimelineBlock,
  TimelineResource,
  TreemapItem,
  WaterfallStep,
} from './types';

const ChartPreviewContext = createContext<boolean>(false);

export const ChartPreviewProvider: React.FC<{
  enabled: boolean;
  children: React.ReactNode;
}> = ({ enabled, children }) => (
  <ChartPreviewContext.Provider value={enabled}>{children}</ChartPreviewContext.Provider>
);

export function useChartPreview(): boolean {
  return useContext(ChartPreviewContext);
}

/**
 * Resolves the effective ChartCard state so preview mock data actually renders
 * when a dashboard passes `state="empty"` for an account without records yet.
 * Loading and error states are always preserved.
 */
export function resolvePreviewEffectiveState(
  state: ChartState,
  previewEnabled: boolean,
  hasRenderedData: boolean
): ChartState {
  if (state === 'loading' || state === 'error') return state;
  if (hasRenderedData && (state === 'ready' || previewEnabled)) return 'ready';
  return 'empty';
}

// Deterministic FNV-1a hash + mulberry32 PRNG so each card renders distinct, stable mock values
// and responds deterministically when the user switches card filters (7J / 30J / Année, etc.).
function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seedKey: string): () => number {
  let state = hashSeed(seedKey) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(locale: ChartLocale | undefined, fr: T, en: T, ar: T): T {
  return locale === 'ar' ? ar : locale === 'en' ? en : fr;
}

function bucketLabels(count: number, locale: ChartLocale | undefined, periodKey?: string): string[] {
  if (periodKey === 'year' || count === 12) {
    return pick(
      locale,
      ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'],
      ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      ['جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان', 'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
    ).slice(0, count);
  }
  if (periodKey === '7d' || count === 7) {
    return pick(
      locale,
      ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      ['إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت', 'أحد']
    ).slice(0, count);
  }
  return Array.from({ length: count }, (_, i) => `J${i * 3 + 1}`);
}

function periodScale(periodKey?: string): number {
  if (periodKey === 'today' || periodKey === '2h') return 0.35;
  if (periodKey === '7d') return 0.65;
  if (periodKey === 'year' || periodKey === 'all') return 3.2;
  return 1;
}

function baseForFormat(format: ChartValueFormat | undefined, rng: () => number): number {
  switch (format) {
    case 'currency':
      return Math.round((140_000 + rng() * 380_000) / 1000) * 1000;
    case 'percent':
      return Math.round((58 + rng() * 32) * 10) / 10;
    case 'duration':
      return Math.round((18 + rng() * 44) * 10) / 10;
    default:
      return Math.round(48 + rng() * 240);
  }
}

export function buildPreviewKpiData(opts: {
  seedKey: string;
  locale?: ChartLocale;
  format?: ChartValueFormat;
  periodKey?: string;
  higherIsBetter?: boolean;
}): {
  value: number;
  previousValue: number;
  deltaPercent: number;
  series: SparkPoint[];
} {
  const rng = makeRng(`kpi:${opts.seedKey}:${opts.periodKey || '30d'}`);
  const count = opts.periodKey === 'year' ? 12 : opts.periodKey === '7d' ? 7 : 10;
  const labels = bucketLabels(count, opts.locale, opts.periodKey);
  const scale = opts.format === 'percent' || opts.format === 'duration' ? 1 : periodScale(opts.periodKey);
  const base = baseForFormat(opts.format, rng) * scale;
  const up = opts.higherIsBetter === false ? rng() > 0.35 : rng() > 0.25;
  const deltaMag = Math.round((3.4 + rng() * 14.2) * 10) / 10;
  const deltaPercent = up ? deltaMag : -deltaMag;

  const series: SparkPoint[] = [];
  let sum = 0;
  let prevSum = 0;
  const perPoint = opts.format === 'percent' || opts.format === 'duration' ? base : base / count;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin((i / Math.max(1, count - 1)) * Math.PI * 1.45 + rng() * 0.4) * 0.16;
    const trend = ((i / Math.max(1, count - 1)) - 0.5) * (up ? 0.18 : -0.14);
    const val = Math.max(
      opts.format === 'percent' ? 4 : 1,
      Math.round(perPoint * (1 + wave + trend + (rng() - 0.5) * 0.16) * 10) / 10
    );
    const prev = Math.max(
      opts.format === 'percent' ? 4 : 1,
      Math.round(perPoint * (0.94 + Math.cos(i * 0.8) * 0.12 + (rng() - 0.5) * 0.14) * 10) / 10
    );
    const clampedVal = opts.format === 'percent' ? Math.min(99, val) : val;
    const clampedPrev = opts.format === 'percent' ? Math.min(99, prev) : prev;
    sum += clampedVal;
    prevSum += clampedPrev;
    series.push({ label: labels[i], value: clampedVal, previous: clampedPrev });
  }

  const value =
    opts.format === 'percent' || opts.format === 'duration'
      ? Math.round((sum / count) * 10) / 10
      : Math.round(sum);
  const previousValue =
    opts.format === 'percent' || opts.format === 'duration'
      ? Math.round((prevSum / count) * 10) / 10
      : Math.round(prevSum);
  return { value, previousValue, deltaPercent, series };
}

export function buildPreviewStackedBuckets(opts: {
  seedKey: string;
  series: StackedSeries[];
  locale?: ChartLocale;
  format?: ChartValueFormat;
  periodKey?: string;
}): StackedBucket[] {
  const rng = makeRng(`stack:${opts.seedKey}:${opts.periodKey || '30d'}`);
  const count = opts.periodKey === 'year' ? 12 : opts.periodKey === '7d' ? 7 : 8;
  const labels = bucketLabels(count, opts.locale, opts.periodKey);
  const unitBase = opts.format === 'currency' ? 28_000 : 22;
  const scale = periodScale(opts.periodKey);
  const safeSeries = opts.series.length > 0 ? opts.series : [{ id: 's1', label: 'A' }, { id: 's2', label: 'B' }];

  return labels.map((label, i) => {
    const values: Record<string, number> = {};
    const pulse = 0.78 + Math.sin(i * 0.9 + rng() * 0.5) * 0.28 + rng() * 0.22;
    safeSeries.forEach((s, si) => {
      const weight = si === 0 ? 1.15 : si === 1 ? 0.65 : 0.42;
      values[s.id] = Math.max(1, Math.round(unitBase * scale * weight * pulse * (0.8 + rng() * 0.45)));
    });
    const cancelled =
      i % 3 === 1 ? Math.max(0, Math.round(unitBase * scale * 0.14 * (0.5 + rng()))) : 0;
    return { label, shortLabel: label, values, cancelled };
  });
}

export function buildPreviewDonutSegments(opts: {
  seedKey: string;
  existing: DonutSegment[];
  locale?: ChartLocale;
  format?: ChartValueFormat;
}): DonutSegment[] {
  const rng = makeRng(`donut:${opts.seedKey}`);
  const mult = opts.format === 'currency' ? 18_500 : 12;
  if (opts.existing.length > 0) {
    return opts.existing.map((seg, i) => ({
      ...seg,
      value: Math.round((4.5 - Math.min(3, i) * 0.8 + rng() * 2.1) * mult),
    }));
  }
  const names = pick(
    opts.locale,
    ['Principal', 'Renouvellements', 'Services', 'Autres'],
    ['Core', 'Renewals', 'Add-ons', 'Other'],
    ['رئيسي', 'تجديدات', 'خدمات', 'أخرى']
  );
  return names.map((label, i) => ({
    id: `prev-${i}`,
    label,
    value: Math.round((4.8 - i * 0.9 + rng() * 1.4) * mult),
  }));
}

export function buildPreviewAreaPoints(opts: {
  seedKey: string;
  locale?: ChartLocale;
  format?: ChartValueFormat;
  periodKey?: string;
}): AreaPoint[] {
  const rng = makeRng(`area:${opts.seedKey}:${opts.periodKey || '30d'}`);
  const count = opts.periodKey === 'year' ? 12 : opts.periodKey === '7d' ? 7 : 10;
  const labels = bucketLabels(count, opts.locale, opts.periodKey);
  const base = opts.format === 'currency' ? 92_000 : opts.format === 'percent' ? 72 : 68;
  const scale = opts.format === 'percent' ? 1 : periodScale(opts.periodKey) * 0.7;

  return labels.map((label, i) => {
    const wave = Math.sin((i / Math.max(1, count - 1)) * Math.PI * 1.7) * 0.22;
    const rawVal = base * scale * (0.9 + wave + rng() * 0.28);
    const rawPrev = base * scale * (0.8 + wave * 0.85 + rng() * 0.22);
    return {
      label,
      value: opts.format === 'percent' ? Math.min(98, Math.round(rawVal)) : Math.round(rawVal),
      previous: opts.format === 'percent' ? Math.min(98, Math.round(rawPrev)) : Math.round(rawPrev),
    };
  });
}

export function buildPreviewGaugeMetrics(opts: {
  seedKey: string;
  existing: GaugeMetric[];
  locale?: ChartLocale;
}): GaugeMetric[] {
  const rng = makeRng(`gauge:${opts.seedKey}`);
  if (opts.existing.length > 0) {
    return opts.existing.map((m) => ({
      ...m,
      value: Math.round(64 + rng() * 28),
      delta: Math.round((1.5 + rng() * 8.4) * 10) / 10,
      target: m.target ?? 85,
    }));
  }
  return [
    {
      id: 'score',
      label: pick(opts.locale, 'Performance', 'Performance', 'الأداء'),
      value: Math.round(72 + rng() * 19),
      delta: 4.8,
      target: 85,
      unit: '%',
    },
  ];
}

export function buildPreviewHeatmap(opts: {
  seedKey: string;
  rows: string[];
  cols: string[];
  locale?: ChartLocale;
}): { rows: string[]; cols: string[]; cells: number[][] } {
  const rng = makeRng(`hm:${opts.seedKey}`);
  const rows =
    opts.rows.length > 0
      ? opts.rows
      : pick(
          opts.locale,
          ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'],
          ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
          ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت']
        );
  const cols =
    opts.cols.length > 0 ? opts.cols : ['08h', '10h', '12h', '14h', '16h', '18h', '20h'];
  const cells = rows.map((_, r) =>
    cols.map((__, c) => {
      const hourPeak = Math.exp(-Math.pow(c - Math.min(cols.length - 2, 4.3), 2) / 5.5);
      const midWeek = r >= 1 && r <= 4 ? 1.15 : 0.72;
      return Math.max(1, Math.round((2 + hourPeak * 18) * midWeek * (0.7 + rng() * 0.6)));
    })
  );
  return { rows, cols, cells };
}

export function buildPreviewRadarAxes(opts: {
  seedKey: string;
  existing: RadarAxis[];
  locale?: ChartLocale;
}): RadarAxis[] {
  const rng = makeRng(`radar:${opts.seedKey}`);
  if (opts.existing.length > 0) {
    return opts.existing.map((a) => ({
      ...a,
      value: Math.round(58 + rng() * 34),
      benchmark: a.benchmark ?? Math.round(62 + rng() * 18),
    }));
  }
  const names = pick(
    opts.locale,
    ['Qualité', 'Vitesse', 'Rétention', 'Marge', 'Occupation'],
    ['Quality', 'Speed', 'Retention', 'Margin', 'Utilization'],
    ['الجودة', 'السرعة', 'الاحتفاظ', 'الهامش', 'الإشغال']
  );
  return names.map((label, i) => ({
    id: `ax-${i}`,
    label,
    value: Math.round(62 + rng() * 30),
    benchmark: 72,
  }));
}

export function buildPreviewRankedList(opts: {
  seedKey: string;
  criteria: RankedCriterion[];
  existing: RankedItem[];
  locale?: ChartLocale;
}): { criteria: RankedCriterion[]; items: RankedItem[] } {
  const rng = makeRng(`rank:${opts.seedKey}`);
  const criteria: RankedCriterion[] =
    opts.criteria.length > 0
      ? opts.criteria
      : [{ id: 'val', label: pick(opts.locale, 'Volume', 'Volume', 'الحجم') }];
  const names =
    opts.existing.length > 0
      ? opts.existing.map((x) => x.label)
      : pick(
          opts.locale,
          ['Forfait Premium', 'Séance Express', 'Pack Trimestriel', 'Coaching Duo', 'Pass Journée'],
          ['Premium Plan', 'Express Session', 'Quarterly Pack', 'Duo Coaching', 'Day Pass'],
          ['باقة بريميوم', 'حصة سريعة', 'باقة ربع سنوية', 'تدريب ثنائي', 'تذكرة يومية']
        );
  const items: RankedItem[] = names.map((label, idx) => {
    const values: Record<string, number> = {};
    criteria.forEach((c) => {
      const mult = c.format === 'currency' ? 42_000 : c.format === 'percent' ? 12 : 18;
      const rankFactor = 1.6 - idx * 0.22;
      values[c.id] =
        c.format === 'percent'
          ? Math.min(96, Math.max(24, Math.round((86 - idx * 9 + rng() * 8))))
          : Math.max(4, Math.round(mult * Math.max(0.4, rankFactor) * (0.85 + rng() * 0.35)));
    });
    return { id: opts.existing[idx]?.id || `rk-${idx}`, label, values };
  });
  return { criteria, items };
}

export function buildPreviewWaffle(opts: { seedKey: string; capacity?: number }): {
  occupied: number;
  capacity: number;
} {
  const rng = makeRng(`waffle:${opts.seedKey}`);
  const capacity = opts.capacity && opts.capacity > 0 ? opts.capacity : 45;
  const pct = 0.62 + rng() * 0.24;
  return { occupied: Math.max(1, Math.min(capacity, Math.round(capacity * pct))), capacity };
}

export function buildPreviewTimeline(opts: {
  seedKey: string;
  resources: TimelineResource[];
  startHour: number;
  endHour: number;
  locale?: ChartLocale;
}): { resources: TimelineResource[]; blocks: TimelineBlock[]; nowHour: number } {
  const rng = makeRng(`tl:${opts.seedKey}`);
  const start = Number.isFinite(opts.startHour) ? opts.startHour : 8;
  const end = Number.isFinite(opts.endHour) && opts.endHour > start ? opts.endHour : 20;
  const resources =
    opts.resources.length > 0
      ? opts.resources
      : pick(
          opts.locale,
          [
            { id: 'r1', label: 'Salle A', meta: '12/15' },
            { id: 'r2', label: 'Salle B', meta: '8/10' },
            { id: 'r3', label: 'Terrain 1', meta: '4/4' },
            { id: 'r4', label: 'Studio C', meta: '6/8' },
          ],
          [
            { id: 'r1', label: 'Room A', meta: '12/15' },
            { id: 'r2', label: 'Room B', meta: '8/10' },
            { id: 'r3', label: 'Court 1', meta: '4/4' },
            { id: 'r4', label: 'Studio C', meta: '6/8' },
          ],
          [
            { id: 'r1', label: 'قاعة أ', meta: '12/15' },
            { id: 'r2', label: 'قاعة ب', meta: '8/10' },
            { id: 'r3', label: 'ملعب 1', meta: '4/4' },
            { id: 'r4', label: 'استوديو ج', meta: '6/8' },
          ]
        );
  const tones: Array<'primary' | 'secondary' | 'neutral'> = ['primary', 'secondary', 'neutral'];
  const slotLabels = pick(
    opts.locale,
    ['Session', 'Réservé', 'Créneau', 'Équipe'],
    ['Session', 'Booked', 'Slot', 'Team'],
    ['حصة', 'محجوز', 'موعد', 'فريق']
  );
  const blocks: TimelineBlock[] = [];
  resources.slice(0, 6).forEach((res, rIdx) => {
    let cursor = start + (rIdx % 2) * 1;
    let b = 0;
    while (cursor + 1.5 <= end - 0.5 && b < 3) {
      const dur = 1.5 + Math.round(rng() * 1) * 0.5;
      const stop = Math.min(end, cursor + dur);
      blocks.push({
        id: `${res.id}-b-${b}`,
        resourceId: res.id,
        label: slotLabels[(rIdx + b) % slotLabels.length],
        startHour: cursor,
        endHour: stop,
        tone: tones[(rIdx + b) % tones.length],
      });
      cursor = stop + 1 + Math.round(rng() * 1);
      b++;
    }
  });
  const nowHour = Math.round((start + (end - start) * 0.55) * 2) / 2;
  return { resources, blocks, nowHour };
}

export function buildPreviewFunnel(opts: {
  seedKey: string;
  existing: FunnelStage[];
  locale?: ChartLocale;
}): FunnelStage[] {
  const rng = makeRng(`funnel:${opts.seedKey}`);
  const base = Math.round(140 + rng() * 110);
  const ratios = [1, 0.72, 0.49, 0.31, 0.19];
  if (opts.existing.length > 0) {
    return opts.existing.map((stage, i) => ({
      ...stage,
      value: Math.max(4, Math.round(base * (ratios[i] ?? Math.max(0.12, 0.85 - i * 0.16)))),
    }));
  }
  const names = pick(
    opts.locale,
    ['Prospects', 'Contactés', 'Visites', 'Inscrits'],
    ['Leads', 'Contacted', 'Trials', 'Converted'],
    ['عملاء محتملون', 'تم التواصل', 'زيارات', 'مشتركون']
  );
  return names.map((label, i) => ({
    id: `fn-${i}`,
    label,
    value: Math.round(base * ratios[i]),
  }));
}

export function buildPreviewWaterfall(opts: {
  seedKey: string;
  existing: WaterfallStep[];
  locale?: ChartLocale;
  format?: ChartValueFormat;
}): WaterfallStep[] {
  const rng = makeRng(`wf:${opts.seedKey}`);
  const mult = opts.format === 'currency' ? 12_000 : 8;
  if (opts.existing.length >= 3) {
    let running = Math.round((18 + rng() * 8) * mult);
    return opts.existing.map((step, idx) => {
      if (idx === 0) return { ...step, kind: 'total', value: running };
      if (idx === opts.existing.length - 1) return { ...step, kind: 'total', value: Math.max(mult, running) };
      const sign = idx % 2 === 1 ? 1 : -1;
      const delta = Math.round((3 + rng() * 6) * mult) * sign;
      running += delta;
      return { ...step, kind: 'delta', value: delta };
    });
  }
  const labels = pick(
    opts.locale,
    ['Base', 'Nouveaux', 'Upgrades', 'Départs', 'Remises', 'Net'],
    ['Opening', 'New', 'Upgrades', 'Churn', 'Discounts', 'Net'],
    ['الأساس', 'جديد', 'ترقيات', 'إلغاءات', 'خصومات', 'الصافي']
  );
  const opening = Math.round(24 * mult);
  const d1 = Math.round(9 * mult);
  const d2 = Math.round(5 * mult);
  const d3 = -Math.round(4 * mult);
  const d4 = -Math.round(2 * mult);
  return [
    { id: 'w0', label: labels[0], value: opening, kind: 'total' },
    { id: 'w1', label: labels[1], value: d1, kind: 'delta' },
    { id: 'w2', label: labels[2], value: d2, kind: 'delta' },
    { id: 'w3', label: labels[3], value: d3, kind: 'delta' },
    { id: 'w4', label: labels[4], value: d4, kind: 'delta' },
    { id: 'w5', label: labels[5], value: opening + d1 + d2 + d3 + d4, kind: 'total' },
  ];
}

export function buildPreviewCohorts(opts: {
  seedKey: string;
  locale?: ChartLocale;
}): CohortRow[] {
  const rng = makeRng(`coh:${opts.seedKey}`);
  const months = pick(
    opts.locale,
    ['Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'],
    ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    ['جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
  );
  return months.map((label, r) => {
    const len = months.length - r;
    const values: Array<number | null> = [];
    for (let c = 0; c < months.length; c++) {
      if (c >= len) values.push(null);
      else if (c === 0) values.push(100);
      else values.push(Math.max(24, Math.round(92 - c * (11 + rng() * 5) + r * 2)));
    }
    return { label, values };
  });
}

export function buildPreviewBubbles(opts: {
  seedKey: string;
  groups: BubbleGroup[];
  locale?: ChartLocale;
}): { groups: BubbleGroup[]; points: BubblePoint[] } {
  const rng = makeRng(`bub:${opts.seedKey}`);
  const groups =
    opts.groups.length > 0
      ? opts.groups
      : [
          { id: 'g1', label: pick(opts.locale, 'Cœur', 'Core', 'أساسي') },
          { id: 'g2', label: pick(opts.locale, 'Croissance', 'Growth', 'نمو') },
          { id: 'g3', label: pick(opts.locale, 'Niche', 'Niche', 'متخصص') },
        ];
  const points: BubblePoint[] = Array.from({ length: 10 }, (_, i) => {
    const grp = groups[i % groups.length];
    return {
      id: `bp-${i}`,
      label: pick(opts.locale, `Segment ${i + 1}`, `Item ${i + 1}`, `عنصر ${i + 1}`),
      groupId: grp.id,
      x: Math.round(12 + rng() * 78),
      y: Math.round(18 + rng() * 72),
      size: Math.round(25 + rng() * 75),
    };
  });
  return { groups, points };
}

export function buildPreviewBullets(opts: {
  seedKey: string;
  existing: BulletItem[];
  locale?: ChartLocale;
  format?: ChartValueFormat;
}): BulletItem[] {
  const rng = makeRng(`bul:${opts.seedKey}`);
  const mult = opts.format === 'currency' ? 120_000 : opts.format === 'percent' ? 1 : 45;
  const labels =
    opts.existing.length > 0
      ? opts.existing.map((x) => x.label)
      : pick(
          opts.locale,
          ['Objectif Mensuel', 'Rétention', 'Conversion', 'Marge Nette'],
          ['Monthly Target', 'Retention', 'Conversion', 'Net Margin'],
          ['الهدف الشهري', 'الاحتفاظ', 'التحويل', 'صافي الهامش']
        );
  return labels.map((label, i) => {
    const target = opts.format === 'percent' ? 80 + (i % 2) * 10 : Math.round((1.8 + rng() * 1.4) * mult);
    const ratio = 0.76 + rng() * 0.34;
    return {
      id: opts.existing[i]?.id || `bl-${i}`,
      label,
      value: Math.round(target * ratio),
      target,
    };
  });
}

export function buildPreviewTreemap(opts: {
  seedKey: string;
  existing: TreemapItem[];
  locale?: ChartLocale;
  format?: ChartValueFormat;
}): TreemapItem[] {
  const rng = makeRng(`tm:${opts.seedKey}`);
  const mult = opts.format === 'currency' ? 24_000 : 16;
  const labels =
    opts.existing.length > 0
      ? opts.existing.map((x) => x.label)
      : pick(
          opts.locale,
          ['Abonnements', 'Services', 'Boutique', 'Options', 'Événements', 'Divers'],
          ['Subscriptions', 'Services', 'Retail', 'Add-ons', 'Events', 'Other'],
          ['الاشتراكات', 'الخدمات', 'المتجر', 'الإضافات', 'الفعاليات', 'أخرى']
        );
  return labels.map((label, i) => ({
    id: opts.existing[i]?.id || `tm-${i}`,
    label,
    value: Math.max(mult, Math.round((6 - Math.min(4.5, i * 0.85) + rng() * 1.5) * mult)),
  }));
}

export function buildPreviewHistogram(opts: {
  seedKey: string;
  existing: HistogramBin[];
}): HistogramBin[] {
  const rng = makeRng(`hist:${opts.seedKey}`);
  const labels =
    opts.existing.length > 0
      ? opts.existing.map((b) => b.label)
      : ['0–2k', '2–4k', '4–6k', '6–8k', '8–10k', '10k+'];
  const mid = (labels.length - 1) / 2;
  return labels.map((label, i) => {
    const bell = Math.exp(-Math.pow(i - mid, 2) / Math.max(1.8, labels.length * 0.6));
    return {
      id: opts.existing[i]?.id || `hb-${i}`,
      label,
      value: Math.max(2, Math.round((6 + bell * 34) * (0.85 + rng() * 0.3))),
    };
  });
}

export function buildPreviewDumbbells(opts: {
  seedKey: string;
  existing: DumbbellItem[];
  locale?: ChartLocale;
  format?: ChartValueFormat;
}): DumbbellItem[] {
  const rng = makeRng(`db:${opts.seedKey}`);
  const mult = opts.format === 'currency' ? 18_000 : opts.format === 'percent' ? 1 : 22;
  const labels =
    opts.existing.length > 0
      ? opts.existing.map((x) => x.label)
      : pick(
          opts.locale,
          ['Zone Nord', 'Centre', 'Zone Sud', 'En ligne'],
          ['North', 'Central', 'South', 'Online'],
          ['الشمال', 'الوسط', 'الجنوب', 'أونلاين']
        );
  return labels.map((label, i) => {
    const prev =
      opts.format === 'percent'
        ? Math.round(52 + rng() * 24)
        : Math.round((2 + rng() * 3.5) * mult);
    const delta =
      opts.format === 'percent'
        ? Math.round((4 + rng() * 14) * (i === 2 ? -1 : 1))
        : Math.round((0.5 + rng() * 1.4) * mult * (i === 2 ? -1 : 1));
    return {
      id: opts.existing[i]?.id || `db-${i}`,
      label,
      prev,
      value: Math.max(1, prev + delta),
    };
  });
}
