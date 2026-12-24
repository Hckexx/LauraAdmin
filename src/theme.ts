import { Platform } from 'react-native';

export const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: "'Courier New', ui-monospace, monospace" }) as string;
export const serif = Platform.select({ ios: 'Georgia', android: 'serif', default: "Georgia, 'Times New Roman', serif" }) as string;

export const c = {
  bg: '#14110e',
  surface: '#1c1814',
  raised: '#262019',
  line: 'rgba(214,190,150,0.14)',
  lineStrong: 'rgba(214,190,150,0.30)',
  ink: '#efe6d2',
  muted: '#a89d88',
  faint: '#7a705f',
  accent: '#d4a84b',
  accentInk: '#1d1405',
  accentSoft: 'rgba(212,168,75,0.14)',
  good: '#8fc77a',
  goodSoft: 'rgba(111,211,160,0.14)',
  warn: '#e8a23c',
  warnSoft: 'rgba(240,179,90,0.14)',
  danger: '#e0675a',
  dangerSoft: 'rgba(242,115,107,0.14)',
  info: '#7fb0c8',
  infoSoft: 'rgba(124,182,242,0.14)',
} as const;

export const radius = { sm: 3, md: 5, lg: 7 } as const;
export type Tone = 'good' | 'warn' | 'danger' | 'info' | 'accent' | 'neutral';

export const toneColor = (t: Tone) =>
  ({ good: c.good, warn: c.warn, danger: c.danger, info: c.info, accent: c.accent, neutral: c.muted })[t];
export const toneSoft = (t: Tone) =>
  ({ good: c.goodSoft, warn: c.warnSoft, danger: c.dangerSoft, info: c.infoSoft, accent: c.accentSoft, neutral: 'rgba(214,190,150,0.10)' })[t];
