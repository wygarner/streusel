// How an AI reply's text shows in the chat (#180, task brief E9). Replies come from a model that reads the
// user's files, the docs and example songs, so they are untrusted: only a fixed subset is formatted
// (paragraphs, `inline code`, fenced code blocks, and safe bare or descriptive http(s) links), always
// as React text nodes.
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

const LINK = /\[([^\]\n]+)\]\(([^)\s]+)\)|https?:\/\/[^\s<>"'`]+/g;

function webUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function links(text: string): ChatInline[] {
  const out: ChatInline[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const last = out.at(-1);
    if (last?.kind === 'text') last.text += value;
    else out.push({ kind: 'text', text: value });
  };
  let at = 0;
  for (const m of text.matchAll(LINK)) {
    const markdown = m[1] !== undefined;
    // Leave sentence punctuation after a bare URL outside it.
    const href = markdown ? m[2]! : m[0].replace(/[.,;:!?)\]]+$/, '');
    const start = m.index;
    if (start > at) pushText(text.slice(at, start));
    if (webUrl(href)) out.push({ kind: 'link', href, text: markdown ? m[1]! : href });
    else pushText(m[0]);
    at = start + (markdown ? m[0].length : href.length);
  }
  if (at < text.length) pushText(text.slice(at));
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
