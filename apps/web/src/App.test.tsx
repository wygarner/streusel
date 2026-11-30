import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('links to the source, as the AGPL requires', () => {
    const html = renderToString(<App sourceUrl="https://example.org/streusel" />);
    expect(html).toContain('href="https://example.org/streusel"');
    expect(html).toContain('Source code (AGPL-3.0-or-later)');
  });
});
