import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import type { Route } from '../../lib/router';
import { readStored, STORAGE_KEYS, writeStored } from '../../lib/storage';
import { cn } from '../../lib/utils';
import { NavLinks } from './NavLinks';

const LINKS_ID = 'side-nav-links';

/**
 * The desktop side nav (md and up). Collapses to an icon-only rail. The choice is remembered in this
 * browser under `streusel.navCollapsed` (configuration-and-secrets.md § Browser storage); when storage
 * is unavailable it lasts for the page only.
 */
export function SideNav({ route, className }: { route: Route; className?: string }) {
  const [collapsed, setCollapsed] = useState(() => readStored(STORAGE_KEYS.navCollapsed) === '1');

  const toggle = () => {
    setCollapsed((c) => {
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
      <NavLinks id={LINKS_ID} route={route} collapsed={collapsed} />
    </aside>
  );
}
