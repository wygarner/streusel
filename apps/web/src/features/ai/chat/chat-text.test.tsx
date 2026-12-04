import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { chatBlocks, chatInline, ChatText } from './ChatText';

describe('chatBlocks', () => {
  it('splits paragraphs and fenced code, keeping single line breaks', () => {
    expect(chatBlocks('One\nline two\n\n```js\nstack(\n  a,\n)\n```\nAfter.')).toEqual([
      { kind: 'paragraph', text: 'One\nline two' },
      { kind: 'code', text: 'stack(\n  a,\n)' },
      { kind: 'paragraph', text: 'After.' },
    ]);
  });

  it('shows an unclosed fence as code while it streams, and hides a half-written opener', () => {
    expect(chatBlocks('See:\n```\ns("bd')).toEqual([
      { kind: 'paragraph', text: 'See:' },
      { kind: 'code', text: 's("bd' },
    ]);
    expect(chatBlocks('See:\n```js')).toEqual([{ kind: 'paragraph', text: 'See:' }]);
  });
});

describe('chatInline', () => {
  it('reads inline code and http(s) links, leaving sentence punctuation out of a link', () => {
    expect(chatInline('Use `.jux(rev)`, see https://strudel.cc/learn/effects/.')).toEqual([
      { kind: 'text', text: 'Use ' },
      { kind: 'code', text: '.jux(rev)' },
      { kind: 'text', text: ', see ' },
      {
        kind: 'link',
        href: 'https://strudel.cc/learn/effects/',
        text: 'https://strudel.cc/learn/effects/',
      },
      { kind: 'text', text: '.' },
    ]);
  });

  it('never links anything but http(s), and leaves a lone backtick as text', () => {
    expect(chatInline('javascript:alert(1) and `x')).toEqual([
      { kind: 'text', text: 'javascript:alert(1) and `x' },
    ]);
  });

  it('renders descriptive http(s) citations and leaves unsafe or relative destinations as text', () => {
    expect(
      chatInline(
        '[Music theory](https://example.org/theory) [bad](javascript:alert(1)) [local](/docs)',
      ),
    ).toEqual([
      { kind: 'link', href: 'https://example.org/theory', text: 'Music theory' },
      { kind: 'text', text: ' [bad](javascript:alert(1)) [local](/docs)' },
    ]);
  });
});

describe('ChatText', () => {
  it('renders markup as text, code in <code>, and links that open a new tab', () => {
    const { container } = render(
      <ChatText
        text={
          '<b onclick="x()">bold</b> &amp; `<img src=x onerror=alert(1)>`\n\n```\n<script>alert(1)</script>\n```\nhttps://strudel.cc/x'
        }
      />,
    );
    expect(container.querySelector('b, img, script')).toBeNull();
    expect(container).toHaveTextContent('<b onclick="x()">bold</b> &amp;');
    expect(container.querySelectorAll('code')).toHaveLength(2);
    const link = container.querySelector('a')!;
    expect(link).toHaveAttribute('href', 'https://strudel.cc/x');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });
});
