import { useLayoutEffect, useState } from 'react';

export interface DockRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * The viewport rectangle of the slot Create's visual is shown over (#128), kept up to date. Null when
 * there is no slot or it has no size (the panel was dragged shut): the frame then stays in normal
 * flow. Measured in a layout effect, so the frame never paints in the wrong place first.
 */
export function useDockRect(slot: HTMLElement | null): DockRect | null {
  const [rect, setRect] = useState<DockRect | null>(null);
  useLayoutEffect(() => {
    if (!slot) {
      setRect(null);
      return;
    }
    const measure = () => {
      const { left, top, width, height } = slot.getBoundingClientRect();
      setRect(width >= 1 && height >= 1 ? { left, top, width, height } : null);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(slot);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [slot]);
  return rect;
}
