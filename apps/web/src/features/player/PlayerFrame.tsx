import type { RefObject } from 'react';
import { cn } from '../../lib/utils';
import type { DockRect } from './useDockRect';

/** The visual's height, shared by the frame and the slot it is shown over in the side panel (#128). */
export const VISUAL_HEIGHT = 'h-[clamp(120px,28vh,240px)]';

/**
 * The sandboxed player iframe, shared by Create and Sounds so the sandbox attributes live in one place.
 * Opaque origin (no allow-same-origin), so code in the player can't reach this page, its storage or
 * its keys. Hidden unless the browser needs a click inside it to start audio, or (Create only) the
 * playing code draws a Strudel visual: then the frame is the visual area (#68).
 *
 * The frame is never moved to another parent: that would reload it and stop the sound. To show the
 * visual in the side panel it is positioned over a slot there instead (#128). No ancestor may have
 * `transform`, `filter`, `contain` or `will-change`, which would re-anchor `position: fixed`.
 */
export function PlayerFrame({
  frameRef,
  title,
  blocked,
  spacing = 'mt-3',
  visual = false,
  dock = null,
}: {
  frameRef: RefObject<HTMLIFrameElement | null>;
  title: string;
  /** True while the player is waiting for a click to start audio. */
  blocked: boolean;
  /** Space above the frame. Create's workspace adds it only while the frame is showing. */
  spacing?: string;
  /** True while the playing code draws a visual: the frame is shown at a fixed height. */
  visual?: boolean;
  /** Where to show the visual. Null: in normal flow. Ignored unless a visual is showing. */
  dock?: DockRect | null;
}) {
  const docked = visual && !blocked ? dock : null;
  return (
    <iframe
      ref={frameRef}
      src="/player.html"
      title={title}
      sandbox="allow-scripts"
      allow="autoplay"
      style={docked ? { position: 'fixed', ...docked } : undefined}
      className={cn(
        spacing,
        'w-full rounded-md border-0',
        blocked ? 'h-12' : 'pointer-events-none',
        !blocked && (visual ? cn(VISUAL_HEIGHT, 'bg-black') : 'h-0'),
      )}
    />
  );
}
