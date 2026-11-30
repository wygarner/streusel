import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import type { Route } from '../../lib/router';
import { cn } from '../../lib/utils';
import { NavLinks } from './NavLinks';
import { SourceLink } from './SourceLink';

/**
 * Narrow screens (below md): a top bar with a menu button that opens the nav as a drawer. Built on the
 * Radix dialog, so focus is trapped and Escape closes it. It always starts closed and always shows
 * labels; the desktop collapsed preference doesn't apply here.
 */
export function MobileNav({
  route,
  sourceUrl,
  className,
  createHref,
}: {
  route: Route;
  sourceUrl: string;
  className?: string;
  createHref?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div
      className={cn(
        'sticky top-0 z-10 flex h-14 items-center gap-2 border-b border-border bg-card px-4',
        className,
      )}
    >
      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <DialogPrimitive.Trigger asChild>
          <Button variant="ghost" size="sm" className="size-9 px-0" aria-label="Open navigation">
            <Menu className="size-5" aria-hidden />
          </Button>
        </DialogPrimitive.Trigger>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/50" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 flex w-64 max-w-[80vw] flex-col gap-4 border-r border-border bg-card p-3 shadow-lg"
          >
            <div className="flex items-center justify-between pl-3">
              <DialogPrimitive.Title className="text-lg font-bold tracking-tight">
                Streusel
              </DialogPrimitive.Title>
              <DialogPrimitive.Close asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="size-9 px-0"
                  aria-label="Close navigation"
                >
                  <X className="size-5" aria-hidden />
                </Button>
              </DialogPrimitive.Close>
            </div>
            <NavLinks route={route} createHref={createHref} onNavigate={() => setOpen(false)} />
            <div className="mt-auto">
              <SourceLink href={sourceUrl} />
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
      <span className="text-lg font-bold tracking-tight">Streusel</span>
    </div>
  );
}
