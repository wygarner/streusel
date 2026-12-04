import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('loadConfig', () => {
  it('binds to loopback by default (#57): Streusel is localhost-only', () => {
    expect(loadConfig({}).host).toBe('127.0.0.1');
    expect(loadConfig({}).modelsDir).toBe('./models');
  });

  it('keeps an explicit HOST (Compose sets 0.0.0.0 inside its private network)', () => {
    expect(loadConfig({ HOST: '0.0.0.0' }).host).toBe('0.0.0.0');
  });

  it('treats an empty Anthropic key as not configured', () => {
    expect(loadConfig({ ANTHROPIC_API_KEY: '  ' }).anthropicApiKey).toBeUndefined();
    expect(loadConfig({ ANTHROPIC_API_KEY: 'sk-test' }).anthropicApiKey).toBe('sk-test');
  });

  it('has no authentication setting', () => {
    expect(
      JSON.stringify(loadConfig({ OPERATOR_TOKEN: 'a-long-operator-token-123' })),
    ).not.toContain('a-long-operator-token-123');
  });
});
