import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { followLink, ROUTE_PATHS } from '../lib/router';

/**
 * An empty page's card with one action to Create. Static: it reads no app state or storage and makes
 * no requests (task brief: collapsible-side-nav § Pages).
 */
export function EmptyState({
  icon: Icon,
  title,
  action,
  children,
}: {
  icon: LucideIcon;
  title: string;
  action: string;
  children: ReactNode;
}) {
  return (
    <Card className="flex flex-col items-center gap-3 py-12 text-center">
      <Icon className="size-10 text-muted-foreground" aria-hidden />
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="max-w-md space-y-2 text-sm text-muted-foreground">{children}</div>
      <Button asChild className="mt-2">
        <a href={ROUTE_PATHS.create} onClick={(e) => followLink(e, ROUTE_PATHS.create)}>
          {action}
        </a>
      </Button>
    </Card>
  );
}
