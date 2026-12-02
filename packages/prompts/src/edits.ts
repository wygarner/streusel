// Targeted edits (prompt v6, #171): a reply changes an existing file with <edit> blocks,
// each naming the exact text to replace, instead of resending the whole file. Browser-safe and pure.
// From v7 (#180) an edit may carry a short display label: <edit label="bass filter">.

export const EDIT_OPEN = '<edit>';
export const EDIT_CLOSE = '</edit>';
/** The longest label kept; longer ones are dropped (display-only, never a failure). */
export const EDIT_LABEL_MAX = 40;

export interface FileEdit {
  old: string;
  new: string;
  /** v7: a short name for the change, shown on its chat chip. Never sent back to the model. */
  label?: string;
}

/** A change to the document, in the original's positions (what CodeMirror takes). */
export interface TextChange {
  from: number;
  to: number;
  insert: string;
}

/** A change from `applyEdits`, with the 1-based edit it came from and that edit's label (#180). */
export interface EditChange extends TextChange {
  edit: number;
  label?: string;
}

export type EditFailure = 'malformed' | 'not_found' | 'ambiguous' | 'overlap';

export type EditResult =
  | { ok: true; code: string; changes: EditChange[] }
  | { ok: false; failures: { edit: number; kind: EditFailure }[] };

export interface SplitEdits {
  /** The text outside the edit blocks. */
  rest: string;
  /** Each closed block, in order; null for one without exactly an <old> and a <new>. */
  list: (FileEdit | null)[];
  /** False when a block is still open (streaming, or cut off). */
  complete: boolean;
}

const BODY = /^\s*<old>([\s\S]*?)<\/old>\s*<new>([\s\S]*?)<\/new>\s*$/;
/** An opening tag: `<edit>` or `<edit label="…">` (v7). */
const OPEN_TAG = /^<edit(?:\s+label="([^"\n<>]*)")?\s*>/;

/** A label worth showing: trimmed, single-line, not empty and not too long. */
function cleanLabel(raw: string | undefined): string | undefined {
  const label = raw?.replace(/\s+/g, ' ').trim();
  return label && label.length <= EDIT_LABEL_MAX ? label : undefined;
}

/**
 * The next opening tag at or after `at`: its position and length, `partial` when the text ends inside
 * what could still become one (streaming), or null when there is none.
 */
function nextOpen(
  text: string,
  at: number,
): { open: number; length: number; label?: string } | { partial: number } | null {
  for (let i = text.indexOf('<edit', at); i !== -1; i = text.indexOf('<edit', i + 1)) {
    const tag = OPEN_TAG.exec(text.slice(i));
    if (tag) {
      const label = cleanLabel(tag[1]);
      return { open: i, length: tag[0].length, ...(label ? { label } : {}) };
    }
    const tail = text.slice(i);
    if (!/[>\n]/.test(tail) && /^<edit(\s|$)/.test(tail)) return { partial: i };
  }
  return null;
}

/** Drops the line breaks that put the tags on their own lines; indentation inside is kept. */
const inner = (raw: string) => raw.replace(/^[^\S\n]*\n/, '').replace(/\n[^\S\n]*$/, '');

export function splitEdits(text: string): SplitEdits {
  const rest: string[] = [];
  const list: (FileEdit | null)[] = [];
  let at = 0;
  for (;;) {
    const tag = nextOpen(text, at);
    if (tag === null) return { rest: rest.concat(text.slice(at)).join(''), list, complete: true };
    if ('partial' in tag)
      // Keep the text before a half-written tag; the tag itself never shows.
      return { rest: rest.concat(text.slice(at, tag.partial)).join(''), list, complete: false };
    const { open, length, label } = tag;
    rest.push(text.slice(at, open));
    const close = text.indexOf(EDIT_CLOSE, open);
    if (close === -1) return { rest: rest.join(''), list, complete: false };
    const body = BODY.exec(text.slice(open + length, close));
    const old = body ? inner(body[1]!) : '';
    list.push(
      body && old.trim() ? { old, new: inner(body[2]!), ...(label ? { label } : {}) } : null,
    );
    at = close + EDIT_CLOSE.length;
  }
}

/** Where `old` is: the one place it fills whole lines, or else the one place it appears at all. */
function locate(code: string, old: string): { from: number; lines: boolean } | EditFailure {
  const all: number[] = [];
  for (let i = code.indexOf(old); i !== -1; i = code.indexOf(old, i + 1)) all.push(i);
  const lines = all.filter((from) => {
    const to = from + old.length;
    return (from === 0 || code[from - 1] === '\n') && (to === code.length || code[to] === '\n');
  });
  if (lines.length === 1) return { from: lines[0]!, lines: true };
  if (lines.length > 1 || all.length > 1) return 'ambiguous';
  return all.length ? { from: all[0]!, lines: false } : 'not_found';
}

/** The smallest change that turns `old` into `next` at `from`. */
function smallest(from: number, old: string, next: string): TextChange {
  let start = 0;
  while (start < old.length && start < next.length && old[start] === next[start]) start++;
  let end = 0;
  while (
    end < old.length - start &&
    end < next.length - start &&
    old[old.length - 1 - end] === next[next.length - 1 - end]
  )
    end++;
  return {
    from: from + start,
    to: from + old.length - end,
    insert: next.slice(start, next.length - end),
  };
}

/**
 * Applies a reply's edits to the file, all or none. Every `old` is matched against the original file,
 * so edits can't depend on each other or overlap.
 */
export function applyEdits(code: string, edits: readonly (FileEdit | null)[]): EditResult {
  const failures: { edit: number; kind: EditFailure }[] = [];
  const placed: { edit: number; change: EditChange }[] = [];
  edits.forEach((e, i) => {
    const at = e ? locate(code, e.old) : 'malformed';
    if (!e || typeof at === 'string') {
      failures.push({ edit: i + 1, kind: at as EditFailure });
      return;
    }
    let { old } = e;
    // Deleting whole lines takes their line break too, so no blank line is left behind.
    if (e.new === '' && at.lines && code[at.from + old.length] === '\n') old += '\n';
    const change: EditChange = {
      ...smallest(at.from, old, e.new),
      edit: i + 1,
      ...(e.label ? { label: e.label } : {}),
    };
    if (change.from !== change.to || change.insert) placed.push({ edit: i + 1, change });
  });
  placed.sort((a, b) => a.change.from - b.change.from || a.change.to - b.change.to);
  placed.forEach((p, i) => {
    if (i > 0 && p.change.from < placed[i - 1]!.change.to)
      failures.push({ edit: p.edit, kind: 'overlap' });
  });
  if (failures.length) return { ok: false, failures };
  const changes = placed.map((p) => p.change);
  let out = '';
  let at = 0;
  for (const c of changes) {
    out += code.slice(at, c.from) + c.insert;
    at = c.to;
  }
  return { ok: true, code: out + code.slice(at), changes };
}

const REASONS: Record<EditFailure, string> = {
  malformed: 'it needs one non-empty <old> and one <new>, and a closing tag for each',
  not_found: 'its <old> text is not in the file',
  ambiguous: 'its <old> text is in the file more than once; include a neighbouring line',
  overlap: 'it changes the same text as another edit; combine them',
};

/** What the model is told, once, when its edits couldn't be applied. Contains no user content. */
export function correctionMessage(
  failures: readonly { edit: number; kind: EditFailure }[],
): string {
  const lines = failures.map((f) => `- Edit ${f.edit}: ${REASONS[f.kind]}.`);
  return [
    'None of your edits were applied, and the file is unchanged:',
    ...lines,
    'Send your whole reply again, with every edit. Copy each <old> exactly from the current file in <pattern>. Your previous reply will not be shown to the user.',
  ].join('\n');
}
