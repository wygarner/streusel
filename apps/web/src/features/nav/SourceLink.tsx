import { FileCode } from 'lucide-react';
import { cn } from '../../lib/utils';

export const SOURCE_LABEL = 'Source code (AGPL-3.0-or-later)';

/**
 * AGPL-3.0-or-later, §13: offer the source to everyone who uses the app over a network. It lives in
 * the nav so it is on every page, including Create's full-screen workspace (#46, C7).
 */
export function SourceLink({ href, collapsed = false }: { href: string; collapsed?: boolean }) {
  return (
    <a
      href={href}
      title={collapsed ? SOURCE_LABEL : undefined}
      className={cn(
        'flex h-10 items-center gap-3 rounded-md px-3 text-xs text-muted-foreground transition-colors',
        'hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
      )}
    >
      <FileCode className="size-5 shrink-0" aria-hidden />
      <span className={cn(collapsed ? 'sr-only' : 'underline')}>{SOURCE_LABEL}</span>
    </a>
  );
}
