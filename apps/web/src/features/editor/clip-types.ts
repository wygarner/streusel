// The standard clip letters live in @streusel/shared, so the Create agent's prompt uses the same list.
export { CLIP_TYPES, CLIP_TYPES_TEXT, isClipLetter, type ClipLetter } from '@streusel/shared';

/** Percent of each hue mixed over the row, behind the text (≥ 4.5:1 text contrast in both themes). */
export const CLIP_TINT = 22;
