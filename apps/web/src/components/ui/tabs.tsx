import * as TabsPrimitive from '@radix-ui/react-tabs';
import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn('flex shrink-0 gap-1 overflow-x-auto border-b border-border px-2', className)}
      {...props}
    />
  );
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        '-mb-px border-b-2 border-transparent px-3 py-2 text-sm font-medium text-muted-foreground transition-colors',
        'hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        'data-[state=active]:border-primary data-[state=active]:text-foreground',
        className,
      )}
      {...props}
    />
  );
}

/**
 * Tab content that stays mounted while inactive (C18: each tab keeps its state), hidden with the
 * `hidden` attribute so assistive tech and tests see only the active tab.
 */
export function TabsContent({
  className,
  value,
  active,
  ...props
}: ComponentProps<typeof TabsPrimitive.Content> & { active: boolean }) {
  return (
    <TabsPrimitive.Content
      forceMount
      value={value}
      hidden={!active}
      className={cn('min-h-0 flex-1 overflow-auto p-4 focus-visible:outline-none', className)}
      {...props}
    />
  );
}
