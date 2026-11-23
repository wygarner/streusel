// System prompt v5: v4 plus coloured, labelled piano rolls (#84). The text lives in prompts/v5/*.md
// (compiled into ../generated/prompts.ts). v5 reuses v3's sections and has its own code rules (a piano
// roll the user asks for is coloured and labelled, in edits too) and code standard (mix lines carry
// labels; `.pianoroll({ labels: 1 })`). Changing it means a new version directory (README § Versioning).
import { V5_SYSTEM } from '../generated/prompts.js';

export const SYSTEM_V5 = V5_SYSTEM;
