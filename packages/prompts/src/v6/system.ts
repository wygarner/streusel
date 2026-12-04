// System prompt v6: v5 with targeted edits (#171). The text lives in prompts/v6/*.md (compiled into
// ../generated/prompts.ts). v6 has its own reply rules (<edit> blocks for changes to an existing file;
// <file> only for an empty file or a full rework) and tools section; the rest is v5's and v3's.
// Changing it means a new version directory (README § Versioning).
import { V6_SYSTEM } from '../generated/prompts.js';

export const SYSTEM_V6 = V6_SYSTEM;
