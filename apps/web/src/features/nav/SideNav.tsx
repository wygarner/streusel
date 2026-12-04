import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import type { Route } from '../../lib/router';
import { readStored, STORAGE_KEYS, writeStored } from '../../lib/storage';
import { cn } from '../../lib/utils';
import { NavLinks } from './NavLinks';
import { SourceLink } from './SourceLink';

const LINKS_ID = 'side-nav-links';

/**
 * The desktop side nav (md and up). Collapses to an icon-only rail. The choice is remembered in this
 * browser under `streusel.navCollapsed` (configuration-and-secrets.md § Browser storage); when storage
 * is unavailable it lasts for the page only.
 *
 * With `autoCollapse` (Create's workspace, #46 C6) the rail is shown regardless of that preference.
 * The toggle then only expands it until the user leaves the page, and never writes the preference.
 */
export function SideNav({
  route,
  sourceUrl,
  autoCollapse = false,
  className,
  createHref,
}: {
  route: Route;
  sourceUrl: string;
  autoCollapse?: boolean;
  className?: string;
  createHref?: string;
}) {
  const [stored, setStored] = useState(() => readStored(STORAGE_KEYS.navCollapsed) === '1');
  const [expandedHere, setExpandedHere] = useState(false);
  // Leaving the auto-collapsing page resets the temporary expansion, so the next visit collapses again.
  const [wasAuto, setWasAuto] = useState(autoCollapse);
  if (wasAuto !== autoCollapse) {
    setWasAuto(autoCollapse);
    if (!autoCollapse) setExpandedHere(false);
  }
  const collapsed = autoCollapse ? !expandedHere : stored;

  const toggle = () => {
    if (autoCollapse) {
      setExpandedHere((e) => !e);
      return;
    }
    setStored((c) => {
      writeStored(STORAGE_KEYS.navCollapsed, c ? '0' : '1');
      return !c;
    });
  };

  return (
    <aside
      className={cn(
        'sticky top-0 h-screen shrink-0 flex-col gap-4 border-r border-border bg-card p-3 transition-[width]',
        collapsed ? 'w-16' : 'w-56',
        className,
      )}
    >
      <div
        className={cn('flex items-center', collapsed ? 'justify-center' : 'justify-between pl-3')}
      >
        {!collapsed && <span className="text-lg font-bold tracking-tight">Streusel</span>}
        <Button
          variant="ghost"
          size="sm"
          className="size-9 px-0"
          aria-label="Side navigation"
          aria-expanded={!collapsed}
          aria-controls={LINKS_ID}
          onClick={toggle}
        >
          {collapsed ? (
            <PanelLeftOpen className="size-5" aria-hidden />
          ) : (
            <PanelLeftClose className="size-5" aria-hidden />
          )}
        </Button>
      </div>
      <NavLinks id={LINKS_ID} route={route} collapsed={collapsed} createHref={createHref} />
      <div className="mt-auto">
        <SourceLink href={sourceUrl} collapsed={collapsed} />
      </div>
    </aside>
  );
}
