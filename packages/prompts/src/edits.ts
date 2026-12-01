// Targeted edits (prompt v6, #171): a reply changes an existing file with <edit> blocks,
// each naming the exact text to replace, instead of resending the whole file. Browser-safe and pure.

export const EDIT_OPEN = '<edit>';
export const EDIT_CLOSE = '</edit>';

export interface FileEdit {
  old: string;
  new: string;
}

/** A change to the document, in the original's positions (what CodeMirror takes). */
export interface TextChange {
  from: number;
  to: number;
  insert: string;
}

export type EditFailure = 'malformed' | 'not_found' | 'ambiguous' | 'overlap';

export type EditResult =
  | { ok: true; code: string; changes: TextChange[] }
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

/** Drops the line breaks that put the tags on their own lines; indentation inside is kept. */
const inner = (raw: string) => raw.replace(/^[^\S\n]*\n/, '').replace(/\n[^\S\n]*$/, '');

export function splitEdits(text: string): SplitEdits {
  const rest: string[] = [];
  const list: (FileEdit | null)[] = [];
  let at = 0;
  for (;;) {
    const open = text.indexOf(EDIT_OPEN, at);
    if (open === -1) return { rest: rest.concat(text.slice(at)).join(''), list, complete: true };
    rest.push(text.slice(at, open));
    const close = text.indexOf(EDIT_CLOSE, open);
    if (close === -1) return { rest: rest.join(''), list, complete: false };
    const body = BODY.exec(text.slice(open + EDIT_OPEN.length, close));
    const old = body ? inner(body[1]!) : '';
    list.push(body && old.trim() ? { old, new: inner(body[2]!) } : null);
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
  const placed: { edit: number; change: TextChange }[] = [];
  edits.forEach((e, i) => {
    const at = e ? locate(code, e.old) : 'malformed';
    if (!e || typeof at === 'string') {
      failures.push({ edit: i + 1, kind: at as EditFailure });
      return;
    }
    let { old } = e;
    // Deleting whole lines takes their line break too, so no blank line is left behind.
    if (e.new === '' && at.lines && code[at.from + old.length] === '\n') old += '\n';
    const change = smallest(at.from, old, e.new);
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
