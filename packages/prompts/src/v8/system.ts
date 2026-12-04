// System prompt v8: v7 with stricter explanation rules (#192): quotes copied from the blocks, labelled
// quotes of removed or replaced code, every change covered, no repeats and a prose length limit. The
// text lives in prompts/v8/*.md (compiled into ../generated/prompts.ts); only the reply rules differ
// from v7. Changing it means a new version directory (README § Versioning).
import { V8_SYSTEM } from '../generated/prompts.js';

export const SYSTEM_V8 = V8_SYSTEM;
