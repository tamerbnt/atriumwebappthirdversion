import type { SiteBackgroundTreatment, SiteModuleBackgroundStyle } from '../../types';

export const PDF_DARK_ANCHOR_BG = '#0E0B0A';

export interface BackgroundPreset {
  id: SiteBackgroundTreatment;
  labelFr: string;
  labelAr: string;
  labelEn: string;
  surfaceBg: string;
  altBg: string;
  cardBg: string;
  fg: string;
  muted: string;
  line: string;
  backgroundCss?: string;
}

export const GLOBAL_BACKGROUND_PRESETS: Record<SiteBackgroundTreatment, BackgroundPreset> = {
  warm_paper: {
    id: 'warm_paper',
    labelFr: 'Papier chaud',
    labelAr: 'ورق دافئ',
    labelEn: 'Warm paper',
    surfaceBg: '#FBF8F5',
    altBg: '#F1E9DC',
    cardBg: '#FFFFFF',
    fg: '#14110F',
    muted: '#5C544D',
    line: '#E4DCD5',
  },
  crisp_white: {
    id: 'crisp_white',
    labelFr: 'Blanc net',
    labelAr: 'أبيض نقي',
    labelEn: 'Crisp white',
    surfaceBg: '#FFFFFF',
    altBg: '#F5F5F4',
    cardBg: '#FFFFFF',
    fg: '#111111',
    muted: '#57534E',
    line: '#E7E5E4',
  },
  mineral_sand: {
    id: 'mineral_sand',
    labelFr: 'Sable minéral',
    labelAr: 'رمل معدني',
    labelEn: 'Mineral sand',
    surfaceBg: '#F6F3EE',
    altBg: '#EBE5DC',
    cardBg: '#FFFFFF',
    fg: '#181411',
    muted: '#5D564F',
    line: '#DFD7CC',
  },
  charcoal_night: {
    id: 'charcoal_night',
    labelFr: 'Nuit charbon',
    labelAr: 'ليل فحمي',
    labelEn: 'Charcoal night',
    surfaceBg: '#14110F',
    altBg: '#1D1815',
    cardBg: '#231D19',
    fg: '#F7F2EC',
    muted: '#C2B7AD',
    line: '#332B26',
  },
  slate_technical: {
    id: 'slate_technical',
    labelFr: 'Ardoise technique',
    labelAr: 'إردوازي تقني',
    labelEn: 'Slate technical',
    surfaceBg: '#F4F6F8',
    altBg: '#E7ECF1',
    cardBg: '#FFFFFF',
    fg: '#111827',
    muted: '#4B5563',
    line: '#D7DFE7',
  },
  radial_glow: {
    id: 'radial_glow',
    labelFr: 'Halo radial',
    labelAr: 'توهج شعاعي',
    labelEn: 'Radial glow',
    surfaceBg: '#FBF8F5',
    altBg: '#F2ECE3',
    cardBg: '#FFFFFF',
    fg: '#14110F',
    muted: '#5C544D',
    line: '#E4DCD5',
    backgroundCss: 'radial-gradient(circle at top right, rgba(207,90,46,0.12), transparent 55%), #FBF8F5',
  },
  architectural_grid: {
    id: 'architectural_grid',
    labelFr: 'Grille architecturale',
    labelAr: 'شبكة معمارية',
    labelEn: 'Architectural grid',
    surfaceBg: '#FBF8F5',
    altBg: '#F2ECE3',
    cardBg: '#FFFFFF',
    fg: '#14110F',
    muted: '#5C544D',
    line: '#E4DCD5',
    backgroundCss:
      'linear-gradient(to right, rgba(20,17,15,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(20,17,15,0.04) 1px, transparent 1px), #FBF8F5',
  },
  gradient_wash: {
    id: 'gradient_wash',
    labelFr: 'Lavis dégradé',
    labelAr: 'تدرج لوني',
    labelEn: 'Gradient wash',
    surfaceBg: '#FBF8F5',
    altBg: '#F1E9DC',
    cardBg: '#FFFFFF',
    fg: '#14110F',
    muted: '#5C544D',
    line: '#E4DCD5',
    backgroundCss: 'linear-gradient(180deg, #FBF8F5 0%, #F1E9DC 100%)',
  },
  wireframe_qa: {
    id: 'wireframe_qa',
    labelFr: 'Maquette QA',
    labelAr: 'نموذج اختبار',
    labelEn: 'Wireframe QA',
    surfaceBg: '#FFFFFF',
    altBg: '#F3F4F6',
    cardBg: '#FFFFFF',
    fg: '#111827',
    muted: '#6B7280',
    line: '#D1D5DB',
  },
};

function parseHex(hex: string): [number, number, number] {
  const clean = (hex || '').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (Number.isNaN(n)) return [20, 17, 15];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function ensureAccessibleInk(bgHex: string): string {
  const dark = '#14110F';
  const light = '#FFFFFF';
  return getContrastRatio(bgHex, light) >= getContrastRatio(bgHex, dark) ? light : dark;
}

function mixHex(hexA: string, hexB: string, ratio: number): string {
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${toHex(r1 + (r2 - r1) * ratio)}${toHex(g1 + (g2 - g1) * ratio)}${toHex(b1 + (b2 - b1) * ratio)}`;
}

export function ensureAccessibleAccent(accentHex: string, bgHex: string): string {
  const candidate = (accentHex || '#E8643F').trim();
  if (getContrastRatio(candidate, bgHex) >= 3.0) return candidate;
  const bgLum = relativeLuminance(bgHex);
  const target = bgLum > 0.45 ? '#14110F' : '#FFFFFF';
  for (let i = 1; i <= 10; i++) {
    const adjusted = mixHex(candidate, target, i * 0.08);
    if (getContrastRatio(adjusted, bgHex) >= 3.0) return adjusted;
  }
  return target;
}

export function resolveModuleSurface(
  globalBackground: SiteBackgroundTreatment,
  moduleStyle: SiteModuleBackgroundStyle | undefined,
  accentHex: string
): {
  bg: string;
  backgroundCss: string;
  cardBg: string;
  fg: string;
  muted: string;
  line: string;
  accent: string;
  accentFg: string;
} {
  const base =
    GLOBAL_BACKGROUND_PRESETS[globalBackground] || GLOBAL_BACKGROUND_PRESETS.warm_paper;
  let bg = base.surfaceBg;
  let backgroundCss = base.backgroundCss || base.surfaceBg;
  let cardBg = base.cardBg;
  let fg = base.fg;
  let muted = base.muted;
  let line = base.line;

  if (moduleStyle === 'surface_light') {
    bg = '#FFFFFF';
    backgroundCss = '#FFFFFF';
    cardBg = '#FBF8F5';
    fg = '#14110F';
    muted = '#5C544D';
    line = '#E4DCD5';
  } else if (moduleStyle === 'surface_alt') {
    bg = base.altBg;
    backgroundCss = base.altBg;
  } else if (moduleStyle === 'surface_dark') {
    bg = PDF_DARK_ANCHOR_BG;
    backgroundCss = PDF_DARK_ANCHOR_BG;
    cardBg = '#1B1613';
    fg = '#F7F2EC';
    muted = '#C2B7AD';
    line = '#332B26';
  } else if (moduleStyle === 'accent_tint') {
    bg = mixHex(base.surfaceBg, accentHex || '#E8643F', 0.08);
    backgroundCss = bg;
  } else if (moduleStyle === 'hairline_card') {
    bg = base.surfaceBg;
    backgroundCss = base.surfaceBg;
    cardBg = base.surfaceBg;
  }

  const accent = ensureAccessibleAccent(accentHex, bg);
  const accentFg = ensureAccessibleInk(accent);
  return { bg, backgroundCss, cardBg, fg, muted, line, accent, accentFg };
}
