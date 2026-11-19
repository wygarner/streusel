import { describe, expect, it, vi } from 'vitest';
import {
  ParentToPlayer,
  PlayerToParent,
  readFromParent,
  readFromPlayer,
  sendToPlayer,
  truncate,
} from './player';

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

  it('accepts preview and bounded catalog messages', () => {
    expect(
      ParentToPlayer.parse({ v: 1, type: 'preview', id: 'p1', group: 'piano', name: 'piano' }),
    ).toMatchObject({ type: 'preview' });
    const catalog = {
      v: 1,
      type: 'catalog',
      groups: [
        {
          id: 'drum-machines',
          status: 'ok',
          entries: [{ name: 'RolandTR808', variants: 2, drums: ['bd', 'sd'] }],
        },
      ],
    };
    expect(PlayerToParent.parse(catalog)).toEqual(catalog);
  });

  it('rejects invalid names and catalog size violations', () => {
    expect(
      ParentToPlayer.safeParse({
        v: 1,
        type: 'preview',
        id: 'p1',
        group: 'piano',
        name: 'a");fetch("x',
      }).success,
    ).toBe(false);
    expect(
      PlayerToParent.safeParse({
        v: 1,
        type: 'catalog',
        groups: Array.from({ length: 17 }, () => ({ id: 'piano', status: 'ok', entries: [] })),
      }).success,
    ).toBe(false);
    expect(
      PlayerToParent.safeParse({
        v: 1,
        type: 'catalog',
        groups: [{ id: 'piano', status: 'ok', entries: [{ name: 'piano', variants: 1001 }] }],
      }).success,
    ).toBe(false);
  });

  it('accepts stopped with and without an id', () => {
    expect(PlayerToParent.safeParse({ v: 1, type: 'stopped' }).success).toBe(true);
    expect(PlayerToParent.safeParse({ v: 1, type: 'stopped', id: 'p1' }).success).toBe(true);
  });

  it('rejects a catalog from a foreign window', () => {
    const player = {} as Window;
    const event = {
      data: { v: 1, type: 'catalog', groups: [] },
      source: {},
      origin: 'null',
    } as MessageEvent;
    expect(readFromPlayer(event, player)).toBeNull();
  });

  it('truncates long error text', () => {
    expect(truncate('a'.repeat(600))).toHaveLength(500);
  });
});
