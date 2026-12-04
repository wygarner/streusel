import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createPath,
  createTargetFromLocation,
  navigate,
  redirect,
  registerNavigationGuard,
  routeFromPath,
  useRoute,
} from './router';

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

describe('Create locations', () => {
  const token = `l_${'a'.repeat(43)}`;

  it('builds and parses only bounded opaque track targets', () => {
    expect(createPath()).toBe('/create');
    expect(createPath(token)).toBe(`/create?track=${token}`);
    expect(createTargetFromLocation('/create')).toEqual({ kind: 'base' });
    expect(createTargetFromLocation(`/create?track=${token}`)).toEqual({ kind: 'track', token });
    expect(createTargetFromLocation('/create?track=Library%20name')).toEqual({ kind: 'invalid' });
    expect(createTargetFromLocation(`/create?track=${token}&track=${token}`)).toEqual({
      kind: 'invalid',
    });
  });
});

describe('useRoute', () => {
  it('follows navigate(), redirect() and the browser’s Back button', async () => {
    const { result } = renderHook(() => useRoute());
    expect(result.current).toMatchObject({ route: 'create', known: true, location: '/' });

    await act(() => navigate('/library'));
    expect(result.current.route).toBe('library');
    expect(window.location.pathname).toBe('/library');

    await act(() => navigate('/imports'));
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
    expect(result.current).toMatchObject({ route: 'create', known: false, location: '/nope' });
  });

  it('does not add a history entry when navigating to the current page', async () => {
    const { result } = renderHook(() => useRoute());
    const before = window.history.length;
    await act(() => navigate('/'));
    expect(window.history.length).toBe(before);
    expect(result.current.route).toBe('create');
  });

  it('guards a push once and ignores later navigation while the choice is pending', async () => {
    const { result } = renderHook(() => useRoute());
    let answer!: (leave: boolean) => void;
    const pending = new Promise<boolean>((resolve) => (answer = resolve));
    const check = vi.fn(() => pending);
    const unregister = registerNavigationGuard(check);

    const first = navigate('/library');
    expect(await navigate('/imports')).toBe(false);
    answer(false);
    expect(await first).toBe(false);
    expect(result.current.location).toBe('/');
    expect(check).toHaveBeenCalledTimes(1);

    unregister();
    expect(await navigate('/library')).toBe(true);
    expect(result.current.location).toBe('/library');
  });
});
