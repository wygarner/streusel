import { describe, expect, it } from 'vitest';
import { PARENT_CONNECT_HOSTS, PARENT_CSP, SAMPLE_HOSTS, playerCsp } from './csp';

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
  it('lets the app connect to its own origin only: AI goes through the local API (#57)', () => {
    expect(PARENT_CONNECT_HOSTS).toEqual([]);
    expect(PARENT_CSP).toContain("connect-src 'self';");
    expect(PARENT_CSP).not.toContain('anthropic');
    expect(PARENT_CSP).not.toContain('unsafe-eval');
  });
});
