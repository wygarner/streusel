import { Group, Panel, Separator, type SeparatorProps } from 'react-resizable-panels';
import { cn } from '../../lib/utils';

export { Group as ResizableGroup, Panel as ResizablePanel };
export type { GroupImperativeHandle, PanelImperativeHandle, Layout } from 'react-resizable-panels';

/**
 * The drag handle between two panels. The library gives it `role="separator"`, `aria-valuenow`, and
 * keyboard resizing (arrow keys, Home, End); callers give it an accessible name.
 */
export function ResizableHandle({ className, ...props }: SeparatorProps) {
  return (
    <Separator
      className={cn(
        'relative w-1.5 shrink-0 bg-border transition-colors hover:bg-ring',
        'focus-visible:bg-ring focus-visible:outline-none data-[separator=active]:bg-ring',
        className,
      )}
      {...props}
    />
  );
}
