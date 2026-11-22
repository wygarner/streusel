import { useCallback, useEffect, useRef, useState } from 'react';
import {
  readFromPlayer,
  sendToPlayer,
  type CatalogGroup,
  type GroupId,
  type PLAYER_ERROR_CODES,
  type SliderId,
  type SliderSpec,
} from '../../protocol/player';

export type PlayerStatus =
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'starting' }
  | { kind: 'playing' }
  | { kind: 'audio_blocked' }
  | { kind: 'error'; message: string; code?: (typeof PLAYER_ERROR_CODES)[number] };

/** The sound most recently sent for preview. `id` matches the player's `playing`/`stopped`/`error`. */
export interface PreviewTarget {
  id: string;
  group: GroupId;
  name: string;
}

const PREVIEW_ID = /^p\d+$/;

/** The sliders in the code of one evaluation, and that code (to check positions before showing them). */
export interface SliderSet {
  evalId: string;
  code: string;
  sliders: SliderSpec[];
}

/** Parent side of the sandboxed player. All traffic goes through the typed protocol. */
export function usePlayer() {
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const [status, setStatus] = useState<PlayerStatus>({ kind: 'loading' });
  // The catalog of sounds the player registered (the Sounds page uses it; Create ignores it).
  const [catalog, setCatalog] = useState<CatalogGroup[] | null>(null);
  const [previewing, setPreviewing] = useState<PreviewTarget | null>(null);
  const previewId = useRef<string | null>(null);
  const seq = useRef(0);
  // Whether the playing code draws a Strudel visual (Create shows the player below the editor).
  const [visual, setVisual] = useState(false);
  const [sliders, setSliders] = useState<SliderSet | null>(null);
  const evaluated = useRef<{ id: string; code: string } | null>(null);
  // Slider drags are sent at most once per animation frame, latest value per slider.
  const pendingSliders = useRef(new Map<SliderId, number>());
  const sliderFrame = useRef<number | null>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const player = frameRef.current?.contentWindow ?? null;
      const msg = readFromPlayer(event, player);
      if (!msg) {
        // Only a catalog from our own player that failed validation is worth a log line (no content).
        const data: unknown = event.data;
        if (
          player &&
          event.source === player &&
          typeof data === 'object' &&
          data !== null &&
          (data as { type?: unknown }).type === 'catalog'
        ) {
          console.warn('[streusel] sound catalog rejected');
        }
        return;
      }
      // A reply about an earlier preview (the user has since started another) is stale.
      if ('id' in msg && msg.id && PREVIEW_ID.test(msg.id) && msg.id !== previewId.current) return;
      switch (msg.type) {
        case 'catalog':
          setCatalog(msg.groups);
          break;
        case 'ready':
          setStatus({ kind: 'ready' });
          break;
        case 'playing':
          setStatus({ kind: 'playing' });
          setVisual(msg.visual === true);
          break;
        case 'sliders': {
          const sent = evaluated.current;
          if (sent && sent.id === msg.id)
            setSliders({ evalId: msg.id, code: sent.code, sliders: msg.sliders });
          break;
        }
        case 'stopped':
          setStatus({ kind: 'ready' });
          setVisual(false);
          break;
        case 'error':
          setStatus(
            msg.code === 'audio_blocked'
              ? { kind: 'audio_blocked' }
              : { kind: 'error', message: msg.message, code: msg.code },
          );
          break;
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const play = useCallback((code: string) => {
    const target = frameRef.current?.contentWindow;
    if (!target) return;
    setStatus({ kind: 'starting' });
    const id = `e${++seq.current}`;
    evaluated.current = { id, code };
    sendToPlayer(target, { v: 1, type: 'evaluate', id, code });
  }, []);

  /** Sends a dragged slider value. Coalesced to one message per slider per animation frame. */
  const setSlider = useCallback((sliderId: SliderId, value: number) => {
    pendingSliders.current.set(sliderId, value);
    if (sliderFrame.current !== null) return;
    sliderFrame.current = requestAnimationFrame(() => {
      sliderFrame.current = null;
      const target = frameRef.current?.contentWindow;
      const values = [...pendingSliders.current];
      pendingSliders.current.clear();
      if (!target) return;
      for (const [id, v] of values)
        sendToPlayer(target, { v: 1, type: 'slider', sliderId: id, value: v });
    });
  }, []);

  useEffect(
    () => () => {
      if (sliderFrame.current !== null) cancelAnimationFrame(sliderFrame.current);
    },
    [],
  );

  /** Asks the player to preview one catalog entry. The player builds the phrase; no code is sent. */
  const preview = useCallback((group: GroupId, name: string) => {
    const target = frameRef.current?.contentWindow;
    if (!target) return;
    const id = `p${++seq.current}`;
    previewId.current = id;
    setPreviewing({ id, group, name });
    setStatus({ kind: 'starting' });
    sendToPlayer(target, { v: 1, type: 'preview', id, group, name });
  }, []);

  const stop = useCallback(() => {
    // Late replies about a preview the user stopped (e.g. one still loading) are stale from now on.
    previewId.current = null;
    const target = frameRef.current?.contentWindow;
    if (target) sendToPlayer(target, { v: 1, type: 'stop' });
  }, []);

  return {
    frameRef,
    status,
    catalog,
    previewing,
    previewId: previewing?.id ?? null,
    visual,
    sliders,
    play,
    preview,
    stop,
    setSlider,
  };
}
