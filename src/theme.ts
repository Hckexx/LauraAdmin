export const c = {
  bg: '#0d0f12',
  surface: '#14171c',
  raised: '#1b1f26',
  line: 'rgba(255,255,255,0.08)',
  lineStrong: 'rgba(255,255,255,0.16)',
  ink: '#f3efe7',
  muted: '#9aa0a8',
  faint: '#69707a',
  accent: '#e5b869',
  accentInk: '#1a1408',
  accentSoft: 'rgba(229,184,105,0.14)',
  good: '#6fd3a0',
  goodSoft: 'rgba(111,211,160,0.14)',
  warn: '#f0b35a',
  warnSoft: 'rgba(240,179,90,0.14)',
  danger: '#f2736b',
  dangerSoft: 'rgba(242,115,107,0.14)',
  info: '#7cb6f2',
  infoSoft: 'rgba(124,182,242,0.14)',
} as const;

export const radius = { sm: 10, md: 14, lg: 20 } as const;
export type Tone = 'good' | 'warn' | 'danger' | 'info' | 'accent' | 'neutral';

export const toneColor = (t: Tone) =>
  ({ good: c.good, warn: c.warn, danger: c.danger, info: c.info, accent: c.accent, neutral: c.muted })[t];
export const toneSoft = (t: Tone) =>
  ({ good: c.goodSoft, warn: c.warnSoft, danger: c.dangerSoft, info: c.infoSoft, accent: c.accentSoft, neutral: 'rgba(255,255,255,0.07)' })[t];
