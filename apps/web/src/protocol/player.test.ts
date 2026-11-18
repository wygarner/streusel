import { describe, expect, it, vi } from 'vitest';
import { readFromParent, readFromPlayer, sendToPlayer, truncate } from './player';

describe('player protocol', () => {
  it('sendToPlayer refuses anything that is not a typed parent message', () => {
    const target = { postMessage: vi.fn() } as unknown as Window;
    expect(() =>
      sendToPlayer(target, { v: 1, type: 'evaluate', id: 'e1', code: 'x', key: 'sk' } as never),
    ).not.toThrow();
    // Unknown keys are stripped, so nothing extra can ride along.
    expect((target.postMessage as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toEqual({
      v: 1,
      type: 'evaluate',
      id: 'e1',
      code: 'x',
    });
    expect(() => sendToPlayer(target, { v: 1, type: 'secret' } as never)).toThrow();
  });

  it('readFromPlayer needs the player window, the opaque origin and a valid shape', () => {
    const player = {} as Window;
    const ev = (data: unknown, source: unknown, origin = 'null') =>
      ({ data, source, origin }) as MessageEvent;
    expect(readFromPlayer(ev({ v: 1, type: 'ready' }, player), player)).toEqual({
      v: 1,
      type: 'ready',
    });
    expect(readFromPlayer(ev({ v: 1, type: 'ready' }, {}), player)).toBeNull();
    expect(
      readFromPlayer(ev({ v: 1, type: 'ready' }, player, 'http://localhost'), player),
    ).toBeNull();
    expect(readFromPlayer(ev({ v: 1, type: 'nope' }, player), player)).toBeNull();
    expect(readFromPlayer(ev({ v: 1, type: 'ready' }, player), null)).toBeNull();
  });

  it('readFromParent accepts only the embedding parent', () => {
    const parent = {} as Window;
    const msg = { v: 1, type: 'stop' };
    expect(readFromParent({ data: msg, source: parent } as MessageEvent, parent)).toEqual(msg);
    expect(readFromParent({ data: msg, source: {} } as MessageEvent, parent)).toBeNull();
  });

  it('truncates long error text', () => {
    expect(truncate('a'.repeat(600))).toHaveLength(500);
  });
});
