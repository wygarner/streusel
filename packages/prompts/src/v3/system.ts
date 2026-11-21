// System prompt v3: the Create agent (#54). The text lives in prompts/v3/*.md (compiled into
// ../generated/prompts.ts). It adds tool guidance, music theory, Strudel and documentation expertise,
// and code rules that allow `.bank()` and catalogue sounds. The reply format (`<file>` blocks) is v2's.
// Changing it means a new version directory (README § Versioning); a unit test pins its exact text.
import { V3_SYSTEM } from '../generated/prompts.js';

export const SYSTEM_V3 = V3_SYSTEM;
