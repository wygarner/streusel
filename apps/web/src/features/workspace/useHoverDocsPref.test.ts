import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../../lib/storage';
import { readHoverDocs, useHoverDocsPref } from './useHoverDocsPref';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('hover docs preference (#178 AC 13–14)', () => {
  it('is on unless exactly off was stored', () => {
    expect(readHoverDocs(null)).toBe(true);
    expect(readHoverDocs('1')).toBe(true);
    expect(readHoverDocs('garbage')).toBe(true);
    expect(readHoverDocs('0')).toBe(false);
  });

  it('remembers the choice as 1 or 0', () => {
    const { result, unmount } = renderHook(() => useHoverDocsPref());
    expect(result.current.on).toBe(true);
    act(() => result.current.setOn(false));
    expect(localStorage.getItem(STORAGE_KEYS.hoverDocs)).toBe('0');
    unmount();
    const again = renderHook(() => useHoverDocsPref());
    expect(again.result.current.on).toBe(false);
    act(() => again.result.current.setOn(true));
    expect(localStorage.getItem(STORAGE_KEYS.hoverDocs)).toBe('1');
  });

  it('still toggles for the session when storage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useHoverDocsPref());
    act(() => result.current.setOn(false));
    expect(result.current.on).toBe(false);
  });
});
