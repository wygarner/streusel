import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { followLink, ROUTE_PATHS } from '../lib/router';

/** An empty section's card, with an optional link to Create. Static: no state, storage or requests. */
export function EmptyState({
  icon: Icon,
  title,
  action,
  children,
}: {
  icon: LucideIcon;
  title: string;
  /** Label of a link to Create. Omitted when the page's own controls are the next step. */
  action?: string;
  children: ReactNode;
}) {
  return (
    <Card className="flex flex-col items-center gap-3 py-12 text-center">
      <Icon className="size-10 text-muted-foreground" aria-hidden />
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="max-w-md space-y-2 text-sm text-muted-foreground">{children}</div>
      {action && (
        <Button asChild className="mt-2">
          <a href={ROUTE_PATHS.create} onClick={(e) => followLink(e, ROUTE_PATHS.create)}>
            {action}
          </a>
        </Button>
      )}
    </Card>
  );
}
