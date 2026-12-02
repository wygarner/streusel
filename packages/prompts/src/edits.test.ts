import { describe, expect, it } from 'vitest';
import { applyEdits, editCorrection, parseChatReply } from './index.js';

const FILE =
  'setcps(1)\n\nstack(\n  s("bd*4"),\n  s("hh*8").gain(0.6),\n  s("hh*8").gain(0.6),\n)\n';
const block = (old: string, next: string) =>
  `<edit>\n<old>\n${old}\n</old>\n<new>\n${next}\n</new>\n</edit>`;
const apply = (code: string, ...edits: [string, string][]) =>
  applyEdits(
    code,
    edits.map(([old, next]) => ({ old, new: next })),
  );
const kinds = (r: ReturnType<typeof apply>) => (r.ok ? [] : r.failures.map((f) => f.kind));

describe('parseChatReply with edits (v6, #171)', () => {
  it('splits edit blocks from the message and keeps indentation', () => {
    const reply = `Louder.\n${block('  s("a"),', '  s("a").gain(1),')}\n${block('x', '')}\nEnjoy.`;
    expect(parseChatReply(reply)).toEqual({
      message: 'Louder.\n\nEnjoy.',
      file: null,
      edits: {
        complete: true,
        list: [
          { old: '  s("a"),', new: '  s("a").gain(1),' },
          { old: 'x', new: '' },
        ],
      },
    });
  });

  it('never shows tags or code at any point of the stream', () => {
    const reply = `Louder.\n${block('SECRET', 'CODE')}\n${block('SECRET2', 'CODE2')}`;
    for (let n = 1; n <= reply.length; n++) {
      const { message, file } = parseChatReply(reply.slice(0, n));
      expect('Louder.'.startsWith(message)).toBe(true);
      expect(file).toBeNull();
    }
    expect(parseChatReply(reply.slice(0, -1)).edits?.complete).toBe(false);
  });

  it('marks a block without an old and a new as malformed', () => {
    for (const bad of [
      '<edit>x</edit>',
      '<edit><old></old><new>a</new></edit>',
      '<edit><old>a</old></edit>',
    ])
      expect(parseChatReply(bad).edits).toEqual({ list: [null], complete: true });
  });

  it('a whole file wins over edits', () => {
    const r = parseChatReply(`Ok.\n${block('a', 'b')}\n<file>\ns("bd")\n</file>`);
    expect(r).toEqual({ message: 'Ok.', file: { code: 's("bd")\n', complete: true } });
  });
});

describe('edit labels (v7, #180)', () => {
  const labelled = (label: string, old: string, next: string) =>
    `<edit label="${label}">\n<old>\n${old}\n</old>\n<new>\n${next}\n</new>\n</edit>`;

  it('reads a label and keeps it out of the message', () => {
    const r = parseChatReply(
      `Brighter.\n${labelled(' bass  filter ', 'a', 'b')}\n${block('c', 'd')}`,
    );
    expect(r.message).toBe('Brighter.');
    expect(r.edits?.list).toEqual([
      { old: 'a', new: 'b', label: 'bass filter' },
      { old: 'c', new: 'd' },
    ]);
  });

  it('drops an empty or over-long label without failing the edit', () => {
    for (const label of ['', '   ', 'x'.repeat(41)])
      expect(parseChatReply(labelled(label, 'a', 'b')).edits?.list).toEqual([
        { old: 'a', new: 'b' },
      ]);
  });

  it('never shows a half-written labelled tag while streaming', () => {
    const reply = `Brighter.\n${labelled('bass', 'SECRET', 'CODE')}`;
    for (let n = 1; n <= reply.length; n++) {
      const { message, file } = parseChatReply(reply.slice(0, n));
      expect('Brighter.'.startsWith(message)).toBe(true);
      expect(file).toBeNull();
    }
  });

  it('leaves other text that starts with <edit alone', () => {
    expect(parseChatReply('Open the <editor> panel.')).toEqual({
      message: 'Open the <editor> panel.',
      file: null,
    });
  });

  it('gives each change its edit number and label, skipping edits that change nothing', () => {
    const r = applyEdits('a\nb\nc\n', [
      { old: 'a', new: 'a' },
      { old: 'b', new: 'B', label: 'second' },
      { old: 'c', new: 'C' },
    ]);
    expect(r.ok && r.changes.map((c) => [c.edit, c.label])).toEqual([
      [2, 'second'],
      [3, undefined],
    ]);
  });
});

describe('applyEdits', () => {
  it('changes only the differing text', () => {
    const r = apply(FILE, ['  s("bd*4"),', '  s("bd*4"),\n  s("cp*2"),']);
    expect(r.ok && r.code).toBe(FILE.replace('s("bd*4"),', 's("bd*4"),\n  s("cp*2"),'));
    const at = FILE.indexOf('s("bd*4"),') + 's("bd*4"),'.length;
    expect(r.ok && r.changes).toEqual([{ from: at, to: at, insert: '\n  s("cp*2"),', edit: 1 }]);
  });

  it('applies several edits in any order, matched against the original', () => {
    const r = apply(FILE, [')', ').slow(2)'], ['setcps(1)', 'setcps(2)']);
    expect(r.ok && r.code).toBe(FILE.replace('(1)', '(2)').replace(/\)\n$/, ').slow(2)\n'));
  });

  it('prefers the one whole-line match over matches inside lines', () => {
    expect(apply('ab\nb\n', ['b', 'c'])).toMatchObject({ ok: true, code: 'ab\nc\n' });
    expect(apply('gain(0.6)', ['0.6', '0.8'])).toMatchObject({ ok: true, code: 'gain(0.8)' });
  });

  it('deletes whole lines without leaving a blank one', () => {
    expect(apply('a\nb\nc\n', ['b', ''])).toMatchObject({ ok: true, code: 'a\nc\n' });
    expect(apply('a\nb', ['b', ''])).toMatchObject({ ok: true, code: 'a\n' });
  });

  it('treats replacement text literally', () => {
    expect(apply('a\n', ['a', "$& $1 $'"])).toMatchObject({ ok: true, code: "$& $1 $'\n" });
  });

  it('an edit that changes nothing is no change', () => {
    expect(apply('a\n', ['a', 'a'])).toEqual({ ok: true, code: 'a\n', changes: [] });
  });

  it('applies nothing when any edit fails', () => {
    expect(kinds(apply(FILE, ['setcps(1)', 'setcps(2)'], ['nope', 'x']))).toEqual(['not_found']);
    expect(kinds(apply(FILE, ['  s("hh*8").gain(0.6),', 'x']))).toEqual(['ambiguous']);
    expect(kinds(apply('abcdef', ['abcd', 'WXYZ'], ['cdef', 'QRST']))).toEqual(['overlap']);
    expect(applyEdits('a', [null])).toEqual({
      ok: false,
      failures: [{ edit: 1, kind: 'malformed' }],
    });
  });
});

describe('editCorrection', () => {
  it('is null for replies that apply or have no edits', () => {
    expect(editCorrection('Just text.', FILE)).toBeNull();
    expect(editCorrection('<file>\ns("bd")\n</file>', FILE)).toBeNull();
    expect(editCorrection(block('setcps(1)', 'setcps(2)'), FILE)).toBeNull();
  });

  it('names each failing edit without repeating any code', () => {
    const text = editCorrection(`${block('SENTINEL', 'x')}\n<edit><old>`, FILE)!;
    expect(text).toContain('Edit 1: its <old> text is not in the file');
    expect(text).toContain('Edit 2: it needs');
    expect(text).not.toContain('SENTINEL');
  });
});
