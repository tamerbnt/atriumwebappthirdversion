export type MotifId = 'm0' | 'm1' | 'm2' | 'm3' | 'm4' | 'm5';

export const SPECTRAL_PALETTE: readonly string[] = [
  '#E8473F',
  '#F28A2E',
  '#F2C23A',
  '#8FCB6B',
  '#3DB9A8',
  '#4A86E6',
  '#8E5BE3',
  '#E0589B',
] as const;

export const MOTIF_SYMBOLS: Record<MotifId, string> = {
  m0: '<circle cx="32" cy="32" r="18" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="32" cy="32" r="6" fill="currentColor"/>',
  m1: '<rect x="14" y="14" width="36" height="36" rx="8" fill="none" stroke="currentColor" stroke-width="4"/><path d="M22 42L42 22" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  m2: '<polygon points="32,12 52,48 12,48" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
  m3: '<path d="M16 32h32M32 16v32" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="32" r="18" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="6 4"/>',
  m4: '<rect x="16" y="20" width="12" height="24" rx="4" fill="currentColor"/><rect x="36" y="14" width="12" height="36" rx="4" fill="none" stroke="currentColor" stroke-width="4"/>',
  m5: '<path d="M14 44c6-16 14-24 18-24s12 8 18 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="20" r="5" fill="currentColor"/>',
};
