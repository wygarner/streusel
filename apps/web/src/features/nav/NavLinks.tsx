import { followLink, type Route } from '../../lib/router';
import { cn } from '../../lib/utils';
import { NAV_ITEMS } from './items';

/**
 * The nav's links. Real `<a href>`s, so they work without JavaScript routing, open in a new tab with a
 * modifier key, and are announced as links. When collapsed, the label is visually hidden but stays the
 * link's accessible name, and a visual-only label appears on hover and keyboard focus.
 */
export function NavLinks({
  route,
  collapsed = false,
  onNavigate,
  createHref,
  id,
}: {
  route: Route;
  collapsed?: boolean;
  /** Called after an in-place navigation (the phone drawer closes itself). */
  onNavigate?: () => void;
  /** Canonical current-track URL while a saved document remains open in Create. */
  createHref?: string;
  id?: string;
}) {
  return (
    <nav aria-label="Main" id={id}>
      <ul className="space-y-1">
        {NAV_ITEMS.map(({ route: r, label, path, icon: Icon }) => {
          const active = r === route;
          const href = r === 'create' ? (createHref ?? path) : path;
          return (
            <li key={r}>
              <a
                href={href}
                aria-current={active ? 'page' : undefined}
                onClick={(e) => {
                  const navigation = followLink(e, href);
                  if (navigation) void navigation.then((moved) => moved && onNavigate?.());
                }}
                className={cn(
                  'group relative flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors',
                  'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Icon className="size-5 shrink-0" aria-hidden />
                <span className={cn(collapsed && 'sr-only')}>{label}</span>
                {collapsed && (
                  <span
                    aria-hidden
                    className={cn(
                      'pointer-events-none absolute top-1/2 left-full z-20 ml-2 -translate-y-1/2 rounded-md border border-border bg-card px-2 py-1 text-xs whitespace-nowrap text-foreground shadow-sm',
                      'opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100',
                    )}
                  >
                    {label}
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
