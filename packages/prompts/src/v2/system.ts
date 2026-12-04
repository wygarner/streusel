// System prompt v2: the Create workspace chat (#46). The text lives in prompts/v2/system.md, which
// includes v1's code rules and reference (compiled into ../generated/prompts.ts). The model explains
// briefly and, when it changes the file, returns the whole new file in one <file> block.
// Changing it means a new version directory (README § Versioning); a unit test pins v2's exact text.
import { V2_SYSTEM } from '../generated/prompts.js';

/** The reply's file-block tags. The Markdown writes them literally; a unit test keeps them in step. */
export const FILE_OPEN = '<file>';
export const FILE_CLOSE = '</file>';

export const SYSTEM_V2 = V2_SYSTEM;
