import type { TrackClock } from '@streusel/pattern-gen';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  KEYS_ID,
  readFromPlayer,
  sendToPlayer,
  type CatalogGroup,
  type GroupId,
  type HighlightRange,
  type KeysSound as KeysSoundTarget,
  type TakeMessage,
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

/** The Keys sound most recently asked to load (#100), and how that went. */
export type KeysSound = KeysSoundTarget & {
  id: string;
  state: 'loading' | 'ready' | 'error';
  code?: (typeof PLAYER_ERROR_CODES)[number];
};

/** A Keys take to play once: numbers only; the player writes the code. */
export type TakeToPlay = Omit<TakeMessage, 'v' | 'type' | 'id' | 'group' | 'name'> &
  KeysSoundTarget;

/** The sliders in the code of one evaluation, and that code (to check positions before showing them). */
export interface SliderSet {
  evalId: string;
  code: string;
  sliders: SliderSpec[];
}

/** What is sounding now: ranges of `code` (the code of the evaluation that is playing). */
export interface Highlights {
  /** The evaluation the ranges belong to. */
  evalId: string;
  code: string;
  ranges: HighlightRange[];
}
/** Called with each new set of highlights, or null when playback stops. */
export type HighlightListener = (highlights: Highlights | null) => void;
/** Subscribes to highlights; returns the unsubscribe function. */
export type SubscribeHighlights = (listener: HighlightListener) => () => void;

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
  // The evaluation the player reported playing, and its code: highlights refer to it (#97). Delivered
  // to listeners directly, not through React state, as they can arrive every animation frame.
  const playingCode = useRef<{ id: string; code: string } | null>(null);
  const highlightListeners = useRef(new Set<HighlightListener>());
  // Keys (#100): the latest sound load and take; replies about earlier ones are stale.
  const [keysSound, setKeysSound] = useState<KeysSound | null>(null);
  const keysLoadId = useRef<string | null>(null);
  const takeId = useRef<string | null>(null);
  // Keys clips (#119): when the playing take's first step was heard (epoch ms; null when the player
  // couldn't tell), for the clip editor's playhead.
  const [takeStart, setTakeStart] = useState<{ id: string; at: number | null } | null>(null);
  // Create (#119): where the playing track is, from its untrusted `clock` messages.
  const clock = useRef<TrackClock | null>(null);

  useEffect(() => {
    const emitHighlights = (highlights: Highlights | null) => {
      for (const listener of highlightListeners.current) listener(highlights);
    };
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
      // Keys replies: a sound load reports only to `keysSound`; a take is like a preview.
      if ('id' in msg && msg.id && KEYS_ID.test(msg.id)) {
        if (msg.id === keysLoadId.current) {
          if (msg.type === 'loaded')
            setKeysSound((s) => (s && s.id === msg.id ? { ...s, state: 'ready' } : s));
          if (msg.type === 'error' && msg.code !== 'audio_blocked') {
            setKeysSound((s) =>
              s && s.id === msg.id ? { ...s, state: 'error', code: msg.code } : s,
            );
            return;
          }
          if (msg.type !== 'error') return;
        } else if (msg.id !== takeId.current) return;
      }
      // A note the player refused (`key-on` has no id): the Keys sound, not a preview, failed.
      if (msg.type === 'error' && !msg.id && msg.code === 'unknown_sound') {
        setKeysSound((s) => (s ? { ...s, state: 'error', code: msg.code } : s));
        return;
      }
      switch (msg.type) {
        case 'catalog':
          setCatalog(msg.groups);
          break;
        case 'ready':
          setStatus({ kind: 'ready' });
          break;
        case 'playing':
          if (evaluated.current?.id === msg.id) playingCode.current = evaluated.current;
          if (msg.id === takeId.current) setTakeStart({ id: msg.id, at: msg.at ?? null });
          setStatus({ kind: 'playing' });
          setVisual(msg.visual === true);
          break;
        case 'sliders': {
          const sent = evaluated.current;
          if (sent && sent.id === msg.id)
            setSliders({ evalId: msg.id, code: sent.code, sliders: msg.sliders });
          break;
        }
        case 'highlight': {
          const playing = playingCode.current;
          if (playing && playing.id === msg.id)
            emitHighlights({ evalId: playing.id, code: playing.code, ranges: msg.ranges });
          break;
        }
        case 'clock':
          // Only about the evaluation that is playing; anything else is stale.
          if (playingCode.current?.id === msg.id)
            clock.current = { at: msg.at, cycle: msg.cycle, cps: msg.cps };
          break;
        case 'stopped':
          playingCode.current = null;
          clock.current = null;
          setTakeStart(null);
          emitHighlights(null);
          setStatus({ kind: 'ready' });
          setVisual(false);
          break;
        case 'error':
          if (msg.code !== 'audio_blocked') {
            clock.current = null;
            setTakeStart(null);
          }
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

  const subscribeHighlights = useCallback<SubscribeHighlights>((listener) => {
    highlightListeners.current.add(listener);
    return () => {
      highlightListeners.current.delete(listener);
    };
  }, []);

  /** Keys: loads a pitched sound ahead of the first note (answer in `keysSound`). */
  const loadKeysSound = useCallback((sound: KeysSoundTarget) => {
    const target = frameRef.current?.contentWindow;
    if (!target) return;
    const id = `k${++seq.current}`;
    keysLoadId.current = id;
    setKeysSound({ id, ...sound, state: 'loading' });
    sendToPlayer(target, { v: 1, type: 'keys-load', id, ...sound });
  }, []);

  /** Keys: starts a held note on `voice`. Sent at once (no batching): latency matters here. */
  const keyOn = useCallback((voice: number, sound: KeysSoundTarget, midi: number) => {
    const target = frameRef.current?.contentWindow;
    if (target) sendToPlayer(target, { v: 1, type: 'key-on', voice, ...sound, midi });
  }, []);

  const keyOff = useCallback((voice: number) => {
    const target = frameRef.current?.contentWindow;
    if (target) sendToPlayer(target, { v: 1, type: 'key-off', voice });
  }, []);

  /**
   * Keys: metronome clicks from `startAt` (epoch ms, heard then): `beats` of them, or continuously
   * until `stopMetronome` or `stop` (#119).
   */
  const startMetronome = useCallback((startAt: number, bpm: number, beats?: number) => {
    const target = frameRef.current?.contentWindow;
    if (!target) return;
    sendToPlayer(target, {
      v: 1,
      type: 'metronome',
      id: `k${++seq.current}`,
      startAt,
      bpm,
      ...(beats === undefined ? {} : { beats }),
    });
  }, []);

  /** Keys: stops metronome clicks only (#119). */
  const stopMetronome = useCallback(() => {
    const target = frameRef.current?.contentWindow;
    if (target) sendToPlayer(target, { v: 1, type: 'metronome-off' });
  }, []);

  /** Create: where the playing track is (#119), or null when nothing is playing or it's unknown. */
  const trackClock = useCallback((): TrackClock | null => clock.current, []);

  /**
   * Keys: plays a take or clip, from step `from`, looping with `loop` (#119). Its `playing`/`stopped`/
   * `error` replies update `status` like a preview.
   */
  const playTake = useCallback((take: TakeToPlay) => {
    const target = frameRef.current?.contentWindow;
    if (!target) return null;
    const id = `k${++seq.current}`;
    takeId.current = id;
    previewId.current = null;
    setPreviewing(null);
    setTakeStart(null);
    setStatus({ kind: 'starting' });
    sendToPlayer(target, { v: 1, type: 'take', id, ...take });
    return id;
  }, []);

  const stop = useCallback(() => {
    // Late replies about a preview the user stopped (e.g. one still loading) are stale from now on.
    previewId.current = null;
    takeId.current = null;
    setTakeStart(null);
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
    subscribeHighlights,
    keysSound,
    loadKeysSound,
    keyOn,
    keyOff,
    startMetronome,
    stopMetronome,
    playTake,
    takeStart,
    trackClock,
  };
}
