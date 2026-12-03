// System prompt v9: v8 plus the one-object playlist layout (#221). Named clips are hoisted function
// declarations so PLAYLIST → LANES → CLIPS → ENGINE evaluates without a temporal-dead-zone error.
// The text lives in prompts/v9/*.md (compiled into ../generated/prompts.ts). Changing it means a new
// version directory (README § Versioning).
import { V9_SYSTEM } from '../generated/prompts.js';

export const SYSTEM_V9 = V9_SYSTEM;
