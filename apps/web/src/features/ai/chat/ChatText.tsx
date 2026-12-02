// How an AI reply's text shows in the chat (#180, task brief E9). Replies come from a model that reads the
// user's files, the docs and example songs, so they are untrusted: only a fixed subset is formatted
// (paragraphs, `inline code`, fenced code blocks and bare http(s) links), always as React text nodes.
// There is no HTML passthrough and no markdown library, and code shown here is never run.
import { Fragment, type ReactNode } from 'react';

export type ChatBlock = { kind: 'paragraph'; text: string } | { kind: 'code'; text: string };

export type ChatInline =
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'link'; href: string; text: string };

/** Splits a reply into paragraphs and fenced code blocks. An unclosed fence (still streaming) runs to the end. */
export function chatBlocks(text: string): ChatBlock[] {
  const blocks: ChatBlock[] = [];
  const paragraphs = (prose: string) => {
    for (const p of prose.split(/\n[^\S\n]*\n/)) {
      const t = p.replace(/^\n+|\n+$/g, '');
      if (t.trim()) blocks.push({ kind: 'paragraph', text: t });
    }
  };
  let at = 0;
  for (;;) {
    const open = text.indexOf('```', at);
    if (open === -1) {
      paragraphs(text.slice(at));
      return blocks;
    }
    paragraphs(text.slice(at, open));
    const lineEnd = text.indexOf('\n', open);
    if (lineEnd === -1) return blocks; // a fence still being written
    const close = text.indexOf('```', lineEnd + 1);
    const body = text.slice(lineEnd + 1, close === -1 ? text.length : close);
    const code = body.replace(/\n$/, '');
    if (code.trim()) blocks.push({ kind: 'code', text: code });
    if (close === -1) return blocks;
    at = close + 3;
  }
}

const LINK = /https?:\/\/[^\s<>"'`]+/g;

function links(text: string): ChatInline[] {
  const out: ChatInline[] = [];
  let at = 0;
  for (const m of text.matchAll(LINK)) {
    // Leave sentence punctuation after a URL outside it.
    const href = m[0].replace(/[.,;:!?)\]]+$/, '');
    const start = m.index;
    if (start > at) out.push({ kind: 'text', text: text.slice(at, start) });
    out.push({ kind: 'link', href, text: href });
    at = start + href.length;
  }
  if (at < text.length) out.push({ kind: 'text', text: text.slice(at) });
  return out;
}

/** Splits a paragraph into text, `inline code` and links. A lone backtick stays text. */
export function chatInline(text: string): ChatInline[] {
  const out: ChatInline[] = [];
  let at = 0;
  for (const m of text.matchAll(/`([^`\n]+)`/g)) {
    if (m.index > at) out.push(...links(text.slice(at, m.index)));
    out.push({ kind: 'code', text: m[1]! });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(...links(text.slice(at)));
  return out;
}

const CODE = 'rounded bg-muted px-1 py-0.5 font-mono text-[0.92em]';

function Inline({ text }: { text: string }): ReactNode {
  return chatInline(text).map((part, i) =>
    part.kind === 'code' ? (
      <code key={i} className={CODE}>
        {part.text}
      </code>
    ) : part.kind === 'link' ? (
      <a
        key={i}
        href={part.href}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2"
      >
        {part.text}
      </a>
    ) : (
      <Fragment key={i}>{part.text}</Fragment>
    ),
  );
}

/** An AI reply's text with the safe formatting subset. */
export function ChatText({ text }: { text: string }) {
  return (
    <div className="space-y-2">
      {chatBlocks(text).map((b, i) =>
        b.kind === 'code' ? (
          <pre
            key={i}
            className="overflow-x-auto rounded-md bg-muted px-2 py-1.5 font-mono text-xs whitespace-pre"
          >
            <code>{b.text}</code>
          </pre>
        ) : (
          <p key={i} className="whitespace-pre-wrap">
            <Inline text={b.text} />
          </p>
        ),
      )}
    </div>
  );
}
