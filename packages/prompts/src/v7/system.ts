// System prompt v7: v6 explaining each change in Strudel syntax, with labelled edits (#180). The text
// lives in prompts/v7/*.md (compiled into ../generated/prompts.ts). v7 has its own reply rules; its
// tools section is v6's and the rest is v5's and v3's. Changing it means a new version directory
// (README § Versioning).
import { V7_SYSTEM } from '../generated/prompts.js';

export const SYSTEM_V7 = V7_SYSTEM;
