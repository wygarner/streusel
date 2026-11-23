import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderDescription } from './renderDescription';

const resolve = (n: string) => ({ chunk: 'chunk', '.chunk': 'chunk', s: 's' })[n] ?? null;

function show(text: string, onOpen = vi.fn()) {
  render(
    <div data-testid="d">{renderDescription(text, { resolve, self: 'chunkBack', onOpen })}</div>,
  );
  return { el: screen.getByTestId('d'), onOpen };
}

describe('renderDescription (#88)', () => {
  it('renders paragraphs, lists, bold, emphasis and code', () => {
    const { el } = show('Line **one** and *two* with `x`.\n\n- a\n- b');
    expect(el.querySelectorAll('p')).toHaveLength(1);
    expect(el.querySelector('strong')).toHaveTextContent('one');
    expect(el.querySelector('em')).toHaveTextContent('two');
    expect(el.querySelector('code')).toHaveTextContent('x');
    expect([...el.querySelectorAll('li')].map((l) => l.textContent)).toEqual(['a', 'b']);
  });

  it('links a code span that names another function, and opens it in the tab', async () => {
    const { onOpen } = show('Like `chunk` but backwards; see `.chunk(4, fn)`.');
    const links = screen.getAllByRole('button', { name: /open chunk/i });
    expect(links).toHaveLength(2);
    await userEvent.click(links[1]!);
    expect(onOpen).toHaveBeenCalledWith('chunk');
  });

  it('never renders HTML or remote links: markup stays text, links show their label only', () => {
    const { el } = show('<img src=x onerror=alert(1)> [docs](https://evil.example) {@link s}');
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('a')).toBeNull();
    expect(el.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(el.textContent).toContain('docs');
    expect(el.textContent).not.toContain('evil.example');
    expect(screen.getByRole('button', { name: /open s/i })).toBeInTheDocument();
  });
});
