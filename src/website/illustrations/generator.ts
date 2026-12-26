import sanitizeHtml from 'sanitize-html';
import type { BusinessCategory } from '../../types';
import { MOTIF_SYMBOLS, SPECTRAL_PALETTE, type MotifId } from '../resources/svgRecipes';

const ALLOWED_SVG_TAGS = [
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
  'title',
  'desc',
  'use',
  'symbol',
];

const ALLOWED_SVG_ATTRS = [
  'viewBox',
  'width',
  'height',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-opacity',
  'fill-opacity',
  'opacity',
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'points',
  'transform',
  'xmlns',
  'id',
  'class',
  'aria-hidden',
  'role',
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientUnits',
  'gradientTransform',
  'clip-path',
  'href',
];

export function sanitizeSvgMarkup(raw: string): string | null {
  const input = (raw || '').trim();
  if (!input || !/<svg[\s>]/i.test(input)) return null;
  if (/javascript:|vbscript:|data:text\/html/i.test(input)) return null;
  const cleaned = sanitizeHtml(input, {
    allowedTags: ALLOWED_SVG_TAGS,
    allowedAttributes: {
      '*': ALLOWED_SVG_ATTRS,
    },
    parser: { lowerCaseTags: false, lowerCaseAttributeNames: false },
  }).trim();
  if (!cleaned || !cleaned.toLowerCase().startsWith('<svg')) return null;
  return cleaned;
}

export function getReferenceSymbolSheet(): string {
  const symbols = (Object.keys(MOTIF_SYMBOLS) as MotifId[])
    .map((id) => `<symbol id="${id}" viewBox="0 0 64 64">${MOTIF_SYMBOLS[id]}</symbol>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true"><defs>${symbols}</defs></svg>`;
}

export function generateCardMotifSvg(index: number, accentHex?: string): string {
  const keys = Object.keys(MOTIF_SYMBOLS) as MotifId[];
  const motif = keys[Math.abs(index) % keys.length];
  const color = accentHex || SPECTRAL_PALETTE[Math.abs(index) % SPECTRAL_PALETTE.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true" style="color:${color}">${MOTIF_SYMBOLS[motif]}</svg>`;
}

export function generateCategoryHeroSvg(params: {
  category: BusinessCategory;
  accentHex?: string;
  motif?: MotifId;
  seed?: number;
  hueShift?: number;
}): string {
  const accent = params.accentHex || '#E8473F';
  const motif: MotifId = params.motif || 'm0';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420" width="100%" height="100%" role="img" aria-label="Atrium illustration"><rect width="640" height="420" rx="20" fill="#14110F"/><circle cx="510" cy="95" r="120" fill="${accent}" opacity="0.22"/><circle cx="140" cy="340" r="140" fill="${accent}" opacity="0.14"/><g transform="translate(220,110) scale(3.1)" style="color:${accent}">${MOTIF_SYMBOLS[motif]}</g></svg>`;
}
