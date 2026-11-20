import type { RefObject } from 'react';
import { cn } from '../../lib/utils';

/**
 * The sandboxed player iframe, shared by Create and Sounds so the sandbox attributes live in one place.
 * Opaque origin (no allow-same-origin), so code in the player can't reach this page, its storage or
 * its keys. Hidden unless the browser needs a click inside it to start audio.
 */
export function PlayerFrame({
  frameRef,
  title,
  blocked,
  spacing = 'mt-3',
}: {
  frameRef: RefObject<HTMLIFrameElement | null>;
  title: string;
  /** True while the player is waiting for a click to start audio. */
  blocked: boolean;
  /** Space above the frame. Create's workspace adds it only while the frame is showing. */
  spacing?: string;
}) {
  return (
    <iframe
      ref={frameRef}
      src="/player.html"
      title={title}
      sandbox="allow-scripts"
      allow="autoplay"
      className={cn(
        spacing,
        'w-full rounded-md border-0',
        blocked ? 'h-12' : 'pointer-events-none h-0',
      )}
    />
  );
}
