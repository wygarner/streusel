// A minimal client-side router for the app's static pages. It also owns guarded Create navigation;
// no route data is ever sent to the player or persisted in browser storage.

import { useSyncExternalStore, type MouseEvent } from 'react';

export const ROUTES = ['library', 'imports', 'create', 'sounds'] as const;
export type Route = (typeof ROUTES)[number];

export const ROUTE_PATHS: Record<Route, string> = {
  library: '/library',
  imports: '/imports',
  create: '/create',
  sounds: '/sounds',
};

export type CreateTarget =
  { kind: 'base' } | { kind: 'track'; token: string } | { kind: 'invalid' };

const TRACK_TOKEN = /^(?:l|i)_[A-Za-z0-9_-]{43}$/;
const HISTORY_INDEX = '__streuselNavIndex';

/** `/` is Create. Returns null for a path that is no page. */
export function routeFromPath(pathname: string): Route | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return 'create';
  return ROUTES.find((r) => ROUTE_PATHS[r] === path) ?? null;
}

export function createPath(token?: string): string {
  return token ? `${ROUTE_PATHS.create}?track=${encodeURIComponent(token)}` : ROUTE_PATHS.create;
}

export function createTargetFromLocation(location: string): CreateTarget {
  const url = new URL(location, 'http://streusel.local');
  if (routeFromPath(url.pathname) !== 'create') return { kind: 'base' };
  const values = url.searchParams.getAll('track');
  if (values.length === 0) return { kind: 'base' };
  if (values.length !== 1 || !TRACK_TOKEN.test(values[0]!)) return { kind: 'invalid' };
  return { kind: 'track', token: values[0]! };
}

export type NavigationGuard = (current: string, next: string) => boolean | Promise<boolean>;

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const snapshot = () => `${window.location.pathname}${window.location.search}`;
const serverSnapshot = () => '/';

let initialized = false;
let acceptedLocation = '/';
let acceptedIndex = 0;
let guard: NavigationGuard | null = null;
let decisionPending = false;
let settledWaiters: (() => void)[] = [];
let traversal: {
  phase: 'restoring' | 'replaying';
  delta: number;
  targetIndex: number;
  targetLocation: string;
  guard: NavigationGuard;
} | null = null;

function decisionSettled() {
  decisionPending = false;
  const waiting = settledWaiters;
  settledWaiters = [];
  waiting.forEach((resolve) => resolve());
}

/** Resolves once no guarded navigation is waiting for the user or still being carried out. */
export async function navigationSettled(): Promise<void> {
  while (decisionPending) await new Promise<void>((resolve) => settledWaiters.push(resolve));
}

const stateRecord = (): Record<string, unknown> =>
  typeof window.history.state === 'object' && window.history.state !== null
    ? { ...(window.history.state as Record<string, unknown>) }
    : {};

function stateIndex(): number | null {
  const value = stateRecord()[HISTORY_INDEX];
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null;
}

function ensureInitialized() {
  if (initialized) return;
  const existing = stateIndex();
  acceptedIndex = existing ?? 0;
  if (existing === null) {
    window.history.replaceState(
      { ...stateRecord(), [HISTORY_INDEX]: acceptedIndex },
      '',
      snapshot(),
    );
  }
  acceptedLocation = snapshot();
  initialized = true;
}

async function decide(candidate: NavigationGuard, current: string, next: string): Promise<boolean> {
  try {
    return await candidate(current, next);
  } catch {
    return false;
  }
}

function acceptPop(targetLocation: string, targetIndex: number) {
  acceptedLocation = targetLocation;
  acceptedIndex = targetIndex;
  traversal = null;
  decisionSettled();
  notify();
}

function onPopState() {
  ensureInitialized();
  const targetLocation = snapshot();
  const targetIndex = stateIndex();

  if (traversal?.phase === 'restoring') {
    const pending = traversal;
    void decide(pending.guard, acceptedLocation, pending.targetLocation).then((leave) => {
      if (!traversal || traversal !== pending) return;
      if (!leave) {
        traversal = null;
        decisionSettled();
        return;
      }
      traversal = { ...pending, phase: 'replaying' };
      window.history.go(pending.delta);
    });
    return;
  }

  if (traversal?.phase === 'replaying') {
    acceptPop(traversal.targetLocation, traversal.targetIndex);
    return;
  }

  if (targetIndex === null) {
    acceptedLocation = targetLocation;
    decisionSettled();
    notify();
    return;
  }

  const delta = targetIndex - acceptedIndex;
  if (!guard || delta === 0) {
    acceptPop(targetLocation, targetIndex);
    return;
  }

  decisionPending = true;
  traversal = {
    phase: 'restoring',
    delta,
    targetIndex,
    targetLocation,
    guard,
  };
  window.history.go(-delta);
}

function subscribe(listener: () => void) {
  ensureInitialized();
  if (listeners.size === 0) window.addEventListener('popstate', onPopState);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener('popstate', onPopState);
      initialized = false;
      traversal = null;
      decisionSettled();
    }
  };
}

export function registerNavigationGuard(next: NavigationGuard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}

/** Moves to `path` as a new history entry. Returns whether navigation occurred. */
export async function navigate(
  path: string,
  { bypassGuard = false }: { bypassGuard?: boolean } = {},
): Promise<boolean> {
  ensureInitialized();
  const next = new URL(path, window.location.href);
  const nextLocation = `${next.pathname}${next.search}`;
  if (acceptedLocation === nextLocation || decisionPending) return false;
  if (!bypassGuard && guard) {
    decisionPending = true;
    const leave = await decide(guard, acceptedLocation, nextLocation);
    decisionSettled();
    if (!leave) return false;
  }
  acceptedIndex += 1;
  window.history.pushState({ ...stateRecord(), [HISTORY_INDEX]: acceptedIndex }, '', nextLocation);
  acceptedLocation = nextLocation;
  notify();
  return true;
}

/** Replaces the current entry without consulting the guard. */
export function replace(path: string): void {
  ensureInitialized();
  const next = new URL(path, window.location.href);
  const nextLocation = `${next.pathname}${next.search}`;
  window.history.replaceState(
    { ...stateRecord(), [HISTORY_INDEX]: acceptedIndex },
    '',
    nextLocation,
  );
  acceptedLocation = nextLocation;
  notify();
}

/** Kept as the redirect name for existing unknown-route call sites. */
export const redirect = replace;

export function useRoute(): {
  route: Route;
  known: boolean;
  location: string;
  createTarget: CreateTarget;
} {
  const location = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const pathname = new URL(location, 'http://streusel.local').pathname;
  const route = routeFromPath(pathname);
  return {
    route: route ?? 'create',
    known: route !== null,
    location,
    createTarget: createTargetFromLocation(location),
  };
}

/** Handles an in-app link. Modified/non-primary clicks remain native browser behavior. */
export function followLink(
  event: MouseEvent<HTMLAnchorElement>,
  path: string,
): Promise<boolean> | null {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return null;
  }
  event.preventDefault();
  return navigate(path);
}
