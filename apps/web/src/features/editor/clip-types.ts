/**
 * The standard clip letters of a playlist lane (2026-12-04, operator). Each lane's `clips` map uses
 * these keys, so a row reads the same in every track: `x x v v b d d d`.
 */
export const CLIP_TYPES = {
  x: { name: 'base', hue: '#3b82f6' },
  v: { name: 'variation', hue: '#8b5cf6' },
  e: { name: 'ease', hue: '#14b8a6' },
  f: { name: 'fade', hue: '#94a3b8' },
  b: { name: 'build', hue: '#f59e0b' },
  d: { name: 'drop', hue: '#ef4444' },
  k: { name: 'break', hue: '#22c55e' },
  t: { name: 'fill', hue: '#ec4899' },
} as const;

export type ClipLetter = keyof typeof CLIP_TYPES;

export const isClipLetter = (key: string): key is ClipLetter => Object.hasOwn(CLIP_TYPES, key);

/** "x base, v variation, …": for messages. */
export const CLIP_TYPES_TEXT = Object.entries(CLIP_TYPES)
  .map(([k, t]) => `${k} ${t.name}`)
  .join(', ');

/** Percent of each hue mixed over the row, behind the text (≥ 4.5:1 text contrast in both themes). */
export const CLIP_TINT = 22;
