import { describe, expect, it } from 'vitest';
import { SONGS_BASE } from '@streusel/strudel-docs';
import {
  PARENT_CONNECT_HOSTS,
  PARENT_CSP,
  SAMPLE_HOSTS,
  SONGS_CONNECT_SOURCE,
  playerCsp,
} from './csp';

describe('player CSP', () => {
  it('keeps the single approved sound host', () => {
    expect(SAMPLE_HOSTS).toEqual(['https://raw.githubusercontent.com']);
  });

  it('keeps the player policy unchanged apart from its build-time script hash', () => {
    expect(playerCsp(['sha256-test'])).toBe(
      "default-src 'none'; script-src 'sha256-test' 'unsafe-eval' data:; connect-src https://raw.githubusercontent.com; media-src https://raw.githubusercontent.com blob: data:; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'",
    );
  });
});

describe('app CSP', () => {
  it('lets the app connect to its own origin and the pinned songs path only (#57, #54 A16)', () => {
    expect(SONGS_CONNECT_SOURCE).toBe(SONGS_BASE);
    expect(SONGS_CONNECT_SOURCE).toMatch(
      /^https:\/\/raw\.githubusercontent\.com\/[^ ;]+\/[0-9a-f]{40}\/$/,
    );
    expect(PARENT_CONNECT_HOSTS).toEqual([SONGS_BASE]);
    expect(PARENT_CSP).toContain(`connect-src 'self' ${SONGS_BASE};`);
    expect(PARENT_CSP).not.toContain('anthropic');
    expect(PARENT_CSP).not.toContain('unsafe-eval');
  });
});
