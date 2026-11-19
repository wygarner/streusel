// A minimal client-side router for the app's static pages (task: collapsible-side-nav).
// No params, loaders or nesting, so no router dependency. Caddy and `vite preview` serve index.html
// for any path, so every page can be reloaded or linked to directly.

import { useSyncExternalStore, type MouseEvent } from 'react';

export const ROUTES = ['library', 'imports', 'create', 'sounds'] as const;
export type Route = (typeof ROUTES)[number];

export const ROUTE_PATHS: Record<Route, string> = {
  library: '/library',
  imports: '/imports',
  create: '/create',
  sounds: '/sounds',
};

/** `/` is Create. Returns null for a path that is no page (the app then redirects to Create). */
export function routeFromPath(pathname: string): Route | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return 'create';
  return ROUTES.find((r) => ROUTE_PATHS[r] === path) ?? null;
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('popstate', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('popstate', listener);
  };
}

const getPath = () => window.location.pathname;
const getServerPath = () => '/';

/** Moves to `path` as a new history entry. */
export function navigate(path: string): void {
  if (window.location.pathname === path) return;
  window.history.pushState(null, '', path);
  notify();
}

/** Replaces the current history entry (used for redirects, so Back doesn't return to them). */
export function redirect(path: string): void {
  window.history.replaceState(null, '', path);
  notify();
}

/**
 * The current page. An unknown path renders Create and is redirected to `/create` (product decision,
 * 2026-11-18: there is no "not found" page). The redirect is done by the caller in an effect.
 */
export function useRoute(): { route: Route; known: boolean } {
  const path = useSyncExternalStore(subscribe, getPath, getServerPath);
  const route = routeFromPath(path);
  return { route: route ?? 'create', known: route !== null };
}

/**
 * Click handler for an in-app `<a href>`: plain left clicks navigate in place. Modified or non-primary
 * clicks (new tab, new window) are left to the browser.
 */
export function followLink(event: MouseEvent<HTMLAnchorElement>, path: string): void {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  event.preventDefault();
  navigate(path);
}
