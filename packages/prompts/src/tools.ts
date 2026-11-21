// The Create agent's read-only tools (#54, task brief A5, A7, A8). Browser-safe: no network, no Node
// APIs. This module defines what the model may call and how every result is bounded and wrapped. The
// executors that fetch the data are supplied by the caller: the web app (PR 4) and the eval harness.
// The formatters below are shared by both, so the app and the eval send the model the same text.
import type { BetaTool } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { AI_TOOL_NAMES, AI_TOOL_RESULT_CHARS, type AiToolName } from '@streusel/shared';

/** A7: lookups (tool calls) per reply. At the limit the loop asks for a final answer without tools. */
export const MAX_LOOKUPS_PER_TURN = 8;
/** A7: longest tool result text, before it is wrapped. Longer results are cut at a line boundary. */
export const TOOL_RESULT_CHARS = AI_TOOL_RESULT_CHARS;
/** A7: most items a list or search returns. */
export const TOOL_LIST_LIMIT = 40;

export const SAVED_SECTIONS = ['library', 'patterns', 'imports'] as const;
export type SavedSection = (typeof SAVED_SECTIONS)[number];

/**
 * A8: the only things a failed lookup tells the model. `limit_reached` marks a call made after the
 * lookup limit, which is answered without running it. Never an exception message or response body.
 */
export const TOOL_FAILURES = [
  'unavailable',
  'not_found',
  'too_large',
  'invalid_input',
  'limit_reached',
] as const;
export type ToolFailure = (typeof TOOL_FAILURES)[number];

/** Thrown by an executor to report a failure by category. Any other error counts as `unavailable`. */
export class ToolError extends Error {
  override name = 'ToolError';
  constructor(readonly kind: ToolFailure) {
    super(kind);
  }
}

type StringProp = {
  type: 'string';
  description: string;
  minLength?: number;
  maxLength: number;
  enum?: readonly string[];
};
interface ToolSchema {
  [key: string]: unknown;
  type: 'object';
  properties: Record<string, StringProp>;
  required: string[];
  additionalProperties: false;
}

const QUERY_CHARS = 200;
const section: StringProp = {
  type: 'string',
  description:
    "library: the user's tracks. patterns: saved snippets. imports: tracks converted from audio.",
  maxLength: 16,
  enum: SAVED_SECTIONS,
};
const query = (description: string): StringProp => ({
  type: 'string',
  description,
  minLength: 1,
  maxLength: QUERY_CHARS,
});

/** A5: seven definitions, all read-only. Fixed per prompt version, so they are cached with it (A4). */
export const TOOL_DEFINITIONS: readonly (BetaTool & {
  name: AiToolName;
  input_schema: ToolSchema;
})[] = [
  {
    name: 'search_sounds',
    description:
      'Search the sounds the player can play: synths, drum machines (banks, with the drums each has), sample sets, pianos and General MIDI instruments. Returns names to use exactly in s(...) and .bank(...).',
    input_schema: {
      type: 'object',
      properties: {
        query: query('A sound, instrument or machine, e.g. "808", "piano", "rhodes", "bass".'),
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_saved',
    description:
      "List the user's saved files in one section, newest first, optionally filtered by name. Returns names to pass to read_saved.",
    input_schema: {
      type: 'object',
      properties: {
        section,
        query: query('Optional text to filter names (and pattern previews) by.'),
      },
      required: ['section'],
      additionalProperties: false,
    },
  },
  {
    name: 'read_saved',
    description:
      "Read one saved file's code. The name must be exactly as list_saved returned it in this reply.",
    input_schema: {
      type: 'object',
      properties: {
        section,
        name: {
          type: 'string',
          description: 'The exact name from list_saved.',
          minLength: 1,
          maxLength: 100,
        },
      },
      required: ['section', 'name'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_docs',
    description:
      'Search the Strudel documentation, workshop and function reference for the version the player runs. Returns ids to pass to read_doc, with their strudel.cc links.',
    input_schema: {
      type: 'object',
      properties: {
        query: query('A function name or topic, e.g. "jux", "voicing", "euclidean rhythms".'),
        kind: {
          type: 'string',
          description: 'Optional: guide, workshop or function.',
          maxLength: 16,
          enum: ['guide', 'workshop', 'function'],
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'read_doc',
    description: 'Read one documentation section or function entry by the id search_docs returned.',
    input_schema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'The id from search_docs, e.g. "fn:jux".',
          minLength: 1,
          maxLength: QUERY_CHARS,
        },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_songs',
    description:
      'Search the example songs and techniques by eefano by title, artist or technique (Strudel function names). Returns paths to pass to read_song.',
    input_schema: {
      type: 'object',
      properties: {
        query: query('A title, artist or technique, e.g. "blackbird", "arp", "swingBy".'),
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'read_song',
    description:
      "Read one example song's code by the path search_songs returned. Credit the song and its author when you use it, and rewrite any external samples with catalogue sounds.",
    input_schema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'The path from search_songs.',
          minLength: 1,
          maxLength: 300,
        },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
];

const SCHEMAS = new Map<string, ToolSchema>(TOOL_DEFINITIONS.map((t) => [t.name, t.input_schema]));

export type ToolInput = Record<string, string>;

export const isToolName = (name: string): name is AiToolName =>
  (AI_TOOL_NAMES as readonly string[]).includes(name);

/**
 * Checks a tool call's input against its definition: known keys only, required keys present, strings
 * within their length and enum. Throws `ToolError('invalid_input')`; never echoes the input.
 */
export function validateToolInput(name: string, input: unknown): ToolInput {
  const schema = SCHEMAS.get(name);
  if (!schema || typeof input !== 'object' || input === null || Array.isArray(input))
    throw new ToolError('invalid_input');
  const out: ToolInput = {};
  for (const [key, value] of Object.entries(input)) {
    const prop = schema.properties[key];
    if (!prop || typeof value !== 'string') throw new ToolError('invalid_input');
    if (value.length < (prop.minLength ?? 0) || value.length > prop.maxLength)
      throw new ToolError('invalid_input');
    if (prop.enum && !prop.enum.includes(value)) throw new ToolError('invalid_input');
    out[key] = value;
  }
  for (const key of schema.required) if (!(key in out)) throw new ToolError('invalid_input');
  return out;
}

/** A7: cuts text over the limit at a line boundary and says how much was left out. */
export function truncateToolText(text: string, max = TOOL_RESULT_CHARS): string {
  if (text.length <= max) return text;
  let cut = text.lastIndexOf('\n', max);
  if (cut < max / 2) cut = max;
  return `${text.slice(0, cut)}\n[truncated: ${text.length - cut} more characters]`;
}

/**
 * A8: a successful result, as data. A `<tool_data` tag inside the text is escaped first, so a saved
 * file or a song can't close the wrapper and pose as instructions.
 */
export function wrapToolResult(tool: AiToolName, text: string): string {
  const escaped = text.replace(/<(\/?)tool_data/gi, '&lt;$1tool_data');
  return `<tool_data source="${tool}">\n${truncateToolText(escaped)}\n</tool_data>`;
}

// ---------------------------------------------------------------------------------------------------
// Result formatters, shared by the app's and the eval's executors. Inputs are structural so this
// module needs neither the player protocol nor the docs package.

/** A catalogue group as the preview-only player reports it (player protocol `CatalogGroup`). */
export type SoundCatalogGroup =
  | {
      id: string;
      status: 'ok';
      entries: readonly { name: string; variants?: number; drums?: readonly string[] }[];
    }
  | { id: string; status: 'unavailable' };

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9#]+/)
    .filter(Boolean);

/** Case-insensitive match of every query word against the candidate texts. */
function matchScore(queryWords: string[], name: string, others: readonly string[]): number {
  const lname = name.toLowerCase();
  const hay = [lname, ...others.map((o) => o.toLowerCase())];
  let score = 0;
  for (const w of queryWords) {
    if (lname === w) score += 4;
    else if (lname.includes(w)) score += 2;
    else if (hay.some((h) => h.includes(w))) score += 1;
    else return 0;
  }
  return score;
}

/** `search_sounds`: catalogue entries whose name, group or drums match every query word. */
export function searchSoundCatalog(groups: readonly SoundCatalogGroup[], q: string): string {
  const queryWords = words(q);
  const hits: { score: number; line: string }[] = [];
  const unavailable: string[] = [];
  for (const group of groups) {
    if (group.status !== 'ok') {
      unavailable.push(group.id);
      continue;
    }
    for (const entry of group.entries) {
      const score = matchScore(queryWords, entry.name, [group.id, ...(entry.drums ?? [])]);
      if (!score) continue;
      const line = entry.drums
        ? `${entry.name} (${group.id}): bank. Use s("bd sd").bank("${entry.name}"). Drums: ${entry.drums.join(', ')}`
        : `${entry.name} (${group.id})${entry.variants && entry.variants > 1 ? `: ${entry.variants} variants, pick one with "${entry.name}:1"` : ''}`;
      hits.push({ score, line });
    }
  }
  hits.sort((a, b) => b.score - a.score);
  const lines = hits.slice(0, TOOL_LIST_LIMIT).map((h) => h.line);
  if (hits.length > TOOL_LIST_LIMIT)
    lines.push(`(${hits.length - TOOL_LIST_LIMIT} more matches: use a more specific query)`);
  if (!lines.length) lines.push('No matching sounds.');
  if (unavailable.length) lines.push(`Not loaded right now: ${unavailable.join(', ')}.`);
  return lines.join('\n');
}

export interface SavedItem {
  name: string;
  /** Patterns only: a short text preview. */
  preview?: string;
}

/** `list_saved`: filters in the caller (never on the API) and lists at most 40 names. */
export function filterSaved<T extends SavedItem>(items: readonly T[], q?: string): T[] {
  if (!q) return items.slice(0, TOOL_LIST_LIMIT);
  const needle = q.toLowerCase();
  return items
    .filter(
      (i) =>
        i.name.toLowerCase().includes(needle) || i.preview?.toLowerCase().includes(needle) === true,
    )
    .slice(0, TOOL_LIST_LIMIT);
}

export function formatSavedList(section: SavedSection, items: readonly SavedItem[], total: number) {
  if (!items.length) return total ? `No ${section} match that query.` : `No saved ${section}.`;
  const lines = items.map((i) => (i.preview ? `${i.name}: ${i.preview}` : i.name));
  if (total > items.length) lines.push(`(${total - items.length} more: use a query to narrow it)`);
  return lines.join('\n');
}

export function formatSavedFile(section: SavedSection, name: string, code: string): string {
  return `${section} file "${name}":\n${code}`;
}

export interface DocHitLike {
  id: string;
  kind: string;
  title: string;
  url: string;
  snippet: string;
}

export function formatDocHits(hits: readonly DocHitLike[]): string {
  if (!hits.length) return 'No matching documentation.';
  return hits
    .slice(0, TOOL_LIST_LIMIT)
    .map((h) => `${h.id} (${h.kind}): ${h.title} <${h.url}>\n  ${h.snippet}`)
    .join('\n');
}

export function formatDoc(doc: { id: string; title: string; url: string; text: string }): string {
  return `${doc.title} <${doc.url}>\n\n${doc.text}`;
}

export interface SongLike {
  path: string;
  kind: string;
  title: string;
  credits: readonly string[];
  functions: readonly string[];
}

export function formatSongHits(songs: readonly SongLike[]): string {
  if (!songs.length) return 'No matching songs.';
  return songs
    .slice(0, TOOL_LIST_LIMIT)
    .map(
      (s) =>
        `${s.path} (${s.kind}): "${s.title}"${s.credits.length ? `, ${s.credits.join('; ')}` : ''}${s.functions.length ? `. Uses ${s.functions.slice(0, 12).join(', ')}` : ''}`,
    )
    .join('\n');
}

export function formatSong(song: SongLike, credit: string, code: string): string {
  return [
    `"${song.title}" (${song.path}). Credit: ${credit}, from eefano/strudel-songs-collection.`,
    'Adapt techniques with catalogue sounds. Never copy samples(...), register(...) or URLs into the file.',
    '',
    code,
  ].join('\n');
}
