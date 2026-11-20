import { useSyncExternalStore } from 'react';

/** Tailwind's `md` breakpoint: the side panel sits beside the editor from here up. */
const QUERY = '(min-width: 768px)';

function subscribe(onChange: () => void) {
  const mql = globalThis.matchMedia?.(QUERY);
  mql?.addEventListener('change', onChange);
  return () => mql?.removeEventListener('change', onChange);
}

/** True at md and up. Environments without matchMedia (tests, server render) count as desktop. */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => globalThis.matchMedia?.(QUERY).matches ?? true,
    () => true,
  );
}
