import { useEffect } from 'react';
import { registerNavigationGuard } from './router';

/** One dirty-state source protects both app navigation and browser-controlled unloads. */
export function useUnsavedChanges({
  active,
  dirty,
  confirmLeave,
}: {
  active: boolean;
  dirty: boolean;
  confirmLeave(): Promise<boolean>;
}) {
  useEffect(() => {
    if (!active || !dirty) return;
    return registerNavigationGuard(() => confirmLeave());
  }, [active, dirty, confirmLeave]);

  useEffect(() => {
    if (!active || !dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [active, dirty]);
}
