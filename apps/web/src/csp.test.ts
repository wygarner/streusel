import { describe, expect, it } from 'vitest';
import { SAMPLE_HOSTS, playerCsp } from './csp';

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
