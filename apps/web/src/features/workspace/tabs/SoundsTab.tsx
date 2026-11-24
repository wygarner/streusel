import { useCallback, useEffect, useRef, type MutableRefObject } from 'react';
import { useSoundCatalog } from '../../sounds/useSoundCatalog';
import type { CatalogEntry } from '../../../protocol/player';
import { SoundBrowser } from '../../sounds/SoundBrowser';

/**
 * Create's Sounds tab (#46): every sound, with search, Preview, Copy and Insert (at the cursor, as
 * valid code: see `soundInsertion`). It renders Create's preview-only sandboxed player, which
 * `SoundCatalogProvider` owns: that player never receives pattern code, so its sound catalog stays
 * trustworthy, and the agent's `search_sounds` reads the same catalog (player-sandbox.md, #54 A10).
 * It mounts on the first visit to the tab, the agent's first sound search or the first opening of the
 * Keys drawer (#100), so Create's startup is unchanged. Its frame is rendered under the editor (see
 * CreatePage), because the Keys drawer plays through the same player.
 *
 * One sound at a time: a preview stops Create's playback, Play in Create stops a preview (via
 * `stopRef`), and the preview stops when the tab is no longer visible. Those stop only a preview (or a
 * Keys take) that is playing: notes held on Keys keep sounding over a track.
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
  const { status, stop } = player;
  const sounding = status.kind === 'starting' || status.kind === 'playing';
  const soundingRef = useRef(sounding);
  soundingRef.current = sounding;
  const stopPreview = useCallback(() => {
    if (soundingRef.current) stop();
  }, [stop]);

  useEffect(() => {
    stopRef.current = stopPreview;
    return () => {
      stopRef.current = null;
    };
  }, [stopRef, stopPreview]);

  const wasVisible = useRef(visible);
  useEffect(() => {
    if (wasVisible.current && !visible) stopPreview();
    wasVisible.current = visible;
  }, [visible, stopPreview]);

  return (
    <div className="space-y-2">
      <SoundBrowser
        player={player}
        onInsert={onInsert}
        onPreviewStart={onPreviewStart}
        headingLevel={3}
        sticky={false}
      />
      {status.kind === 'audio_blocked' && (
        <p className="text-sm text-muted-foreground">
          Your browser needs a click to start audio: select “Click to start audio” under the editor.
        </p>
      )}
    </div>
  );
}
