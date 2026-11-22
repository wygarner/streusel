import { useEffect, useRef, type MutableRefObject } from 'react';
import { PlayerFrame } from '../../player/PlayerFrame';
import { useSoundCatalog } from '../../sounds/useSoundCatalog';
import type { CatalogEntry } from '../../../protocol/player';
import { SoundBrowser } from '../../sounds/SoundBrowser';

/**
 * Create's Sounds tab (#46): every sound, with search, Preview, Copy and Insert (at the cursor, as
 * valid code: see `soundInsertion`). It renders Create's preview-only sandboxed player, which
 * `SoundCatalogProvider` owns: that player never receives pattern code, so its sound catalog stays
 * trustworthy, and the agent's `search_sounds` reads the same catalog (player-sandbox.md, #54 A10).
 * It mounts on the first visit to the tab or the agent's first sound search, so Create's startup is
 * unchanged.
 *
 * One sound at a time: a preview stops Create's playback, Play in Create stops a preview (via
 * `stopRef`), and the preview stops when the tab is no longer visible.
 */
export function SoundsTab({
  visible,
  onInsert,
  onPreviewStart,
  stopRef,
}: {
  visible: boolean;
  onInsert: (entry: CatalogEntry) => string | null | undefined;
  onPreviewStart: () => void;
  stopRef: MutableRefObject<(() => void) | null>;
}) {
  const { player } = useSoundCatalog();
  const { frameRef, status, stop } = player;

  useEffect(() => {
    stopRef.current = stop;
    return () => {
      stopRef.current = null;
    };
  }, [stopRef, stop]);

  const wasVisible = useRef(visible);
  useEffect(() => {
    if (wasVisible.current && !visible) stop();
    wasVisible.current = visible;
  }, [visible, stop]);

  return (
    <div className="space-y-2">
      <SoundBrowser
        player={player}
        onInsert={onInsert}
        onPreviewStart={onPreviewStart}
        headingLevel={3}
        sticky={false}
      />
      <PlayerFrame
        frameRef={frameRef}
        title="Panel sound player"
        blocked={status.kind === 'audio_blocked'}
      />
    </div>
  );
}
