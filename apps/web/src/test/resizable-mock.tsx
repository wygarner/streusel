// jsdom has no layout: every element is 0×0 at (0, 0), so react-resizable-panels treats every pointer
// event as a drag on a separator and takes focus. Unit tests use this pass-through instead; real
// resizing (pointer, keyboard, persistence) is covered by the Playwright specs.
import {
  useImperativeHandle,
  useState,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
} from 'react';

interface Handle {
  collapse: () => void;
  expand: () => void;
  isCollapsed: () => boolean;
  getSize: () => { asPercentage: number; inPixels: number };
  resize: (size: number | string) => void;
}

export function Group({
  children,
  className,
}: HTMLAttributes<HTMLDivElement> & { children?: ReactNode }) {
  return (
    <div data-group className={className}>
      {children}
    </div>
  );
}

export function Panel({
  children,
  className,
  id,
  panelRef,
  defaultSize,
}: {
  children?: ReactNode;
  className?: string;
  id?: string;
  panelRef?: Ref<Handle | null>;
  defaultSize?: number | string;
  [key: string]: unknown;
}) {
  const [collapsed, setCollapsed] = useState(defaultSize === 0);
  useImperativeHandle(panelRef, () => ({
    collapse: () => setCollapsed(true),
    expand: () => setCollapsed(false),
    isCollapsed: () => collapsed,
    getSize: () => ({ asPercentage: collapsed ? 0 : 33, inPixels: 0 }),
    resize: () => {},
  }));
  return (
    <div id={id} data-panel={id} data-collapsed={collapsed || undefined} className={className}>
      {children}
    </div>
  );
}

export function Separator(props: HTMLAttributes<HTMLDivElement> & { [key: string]: unknown }) {
  return <div role="separator" tabIndex={0} aria-label={props['aria-label'] as string} />;
}
