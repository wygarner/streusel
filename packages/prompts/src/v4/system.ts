// System prompt v4: the Create agent with the Streusel code standard (#68). The text lives in
// prompts/v4/*.md (compiled into ../generated/prompts.ts). v4 reuses v3's sections except the code
// rules, which now ask for the standard layout in new files and keep the user's style in edits.
// Changing it means a new version directory (README § Versioning); a unit test pins its exact text.
import { V4_SYSTEM } from '../generated/prompts.js';

export const SYSTEM_V4 = V4_SYSTEM;
