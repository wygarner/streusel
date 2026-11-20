import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../components/ui/button';

/**
 * The side panel at phone width: a full-screen sheet. Its content stays mounted while closed (so the
 * tabs keep their state) and is hidden with `hidden`. While open, everything else on the page is made
 * `inert`, so focus and assistive tech stay in the sheet; Escape closes it and focus returns to the
 * button that opened it. (A force-mounted Radix modal hides the rest of the app even while closed.)
 */
export function PanelSheet({
  id,
  open,
  onClose,
  returnFocus,
  children,
}: {
  id: string;
  open: boolean;
  onClose: () => void;
  returnFocus: () => HTMLElement | null;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const el = sheet.current;
    if (!open || !el) return;
    const others = [...document.body.children].filter((c) => c !== el && !c.contains(el));
    for (const o of others) o.setAttribute('inert', '');
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      for (const o of others) o.removeAttribute('inert');
      returnFocus()?.focus();
    };
  }, [open, onClose, returnFocus]);

  return createPortal(
    <div
      ref={sheet}
      id={id}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      hidden={!open}
      className="fixed inset-0 z-50 flex flex-col bg-card"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-border px-3 py-2">
        <h2 id={`${id}-title`} className="text-base font-semibold">
          Side panel
        </h2>
        <Button
          ref={close}
          variant="ghost"
          size="sm"
          className="size-9 px-0"
          aria-label="Close panel"
          onClick={onClose}
        >
          <X className="size-5" aria-hidden />
        </Button>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>,
    document.body,
  );
}
