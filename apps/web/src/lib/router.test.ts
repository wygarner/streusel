import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { navigate, redirect, routeFromPath, useRoute } from './router';

afterEach(() => window.history.replaceState(null, '', '/'));

describe('routeFromPath', () => {
  it('maps the four pages, with or without a trailing slash', () => {
    expect(routeFromPath('/library')).toBe('library');
    expect(routeFromPath('/imports/')).toBe('imports');
    expect(routeFromPath('/create')).toBe('create');
    expect(routeFromPath('/sounds')).toBe('sounds');
    expect(routeFromPath('/sounds/')).toBe('sounds');
  });

  it('treats / as Create', () => {
    expect(routeFromPath('/')).toBe('create');
    expect(routeFromPath('')).toBe('create');
  });

  it('returns null for anything else', () => {
    expect(routeFromPath('/nope')).toBeNull();
    expect(routeFromPath('/library/extra')).toBeNull();
    expect(routeFromPath('/player.html')).toBeNull();
  });
});

describe('useRoute', () => {
  it('follows navigate(), redirect() and the browser’s Back button', async () => {
    const { result } = renderHook(() => useRoute());
    expect(result.current).toEqual({ route: 'create', known: true });

    act(() => navigate('/library'));
    expect(result.current.route).toBe('library');
    expect(window.location.pathname).toBe('/library');

    act(() => navigate('/imports'));
    expect(result.current.route).toBe('imports');

    const before = window.history.length;
    act(() => redirect('/create'));
    expect(window.history.length).toBe(before); // replaced, not pushed
    expect(result.current.route).toBe('create');

    await act(async () => {
      window.history.back();
      await new Promise((r) => window.addEventListener('popstate', r, { once: true }));
    });
    expect(result.current.route).toBe('library');
  });

  it('renders Create for an unknown path and reports it as unknown', () => {
    window.history.replaceState(null, '', '/nope');
    const { result } = renderHook(() => useRoute());
    expect(result.current).toEqual({ route: 'create', known: false });
  });

  it('does not add a history entry when navigating to the current page', () => {
    const { result } = renderHook(() => useRoute());
    const before = window.history.length;
    act(() => navigate('/'));
    expect(window.history.length).toBe(before);
    expect(result.current.route).toBe('create');
  });
});
