import { stripComments } from '../standard.js';

const SETCPM = /\bsetcpm\(\s*(\d+(?:\.\d+)?)\s*\/\s*4\s*\)/;

/**
 * The BPM a file states in the code standard's form, `setcpm(<bpm>/4)`, read as text (never evaluated),
 * or null when it states none. Commented-out calls don't count.
 */
export function statedBpm(code: string): number | null {
  const match = SETCPM.exec(stripComments(code));
  if (!match) return null;
  const bpm = Number(match[1]);
  return Number.isFinite(bpm) && bpm > 0 ? bpm : null;
}
