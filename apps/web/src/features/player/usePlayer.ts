import type { TrackClock } from '@streusel/pattern-gen';
import type { ChangeDesc } from '@codemirror/state';
import { useCallback, useEffect, useRef, useState } from 'react';
import { inLoop, songCycle, type LoopRange } from '../../protocol/loop';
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
  | { kind: 'paused' }
  /** A clip auditioned alone from the lane card (#219). */
  | { kind: 'audition'; name: string; paused: boolean }
  | { kind: 'audio_blocked' }
  | { kind: 'error'; message: string; code?: (typeof PLAYER_ERROR_CODES)[number] };

/** Create's track (#173). Kept apart from `status`, which an error replaces while the track plays on. */
export type TransportMode = 'stopped' | 'playing' | 'paused';
/** Where Create's track is, in cycles. `cps` is null until the player has reported a tempo. */
export interface TrackPosition {
  cycle: number;
  cps: number | null;
}
/** How long clocks from before a seek are ignored, if none from after it arrives. */
const SEEK_SETTLE_MS = 1_000;
const epochNow = () => performance.timeOrigin + performance.now();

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
  /** Maps positions in `code` to the document's when the code isn't the whole document (#219). */
  toDoc?: ChangeDesc;
}

/**
 * How the code of an evaluation that isn't the whole document (an audition, #219) relates to it: `doc`
 * is the document it was built from, and `toDoc` maps positions in the code to that document.
 */
export interface CodeMap {
  toDoc: ChangeDesc;
  doc: string;
}

/** What is sounding now: ranges of `code` (the code of the evaluation that is playing). */
export interface Highlights {
  /** The evaluation the ranges belong to. */
  evalId: string;
  code: string;
  ranges: HighlightRange[];
  /** Set for an audition (#219): the code is part of the document. */
  map?: CodeMap;
}

/** A clip auditioned alone from the lane card (#219). `held` is where a paused one resumes. */
export interface AuditionState {
  id: string;
  /** Which clip: the lane card's own key for it. */
  key: string;
  /** Its name, for the status and the card's buttons. */
  name: string;
  mode: 'starting' | 'playing' | 'paused';
  held: number;
}

/** What the lane card asks to play: code built from the editor's text, and how it maps back. */
export interface AuditionRequest {
  key: string;
  name: string;
  code: string;
  /** Editor mapping for lane-card highlights. Teaching examples deliberately have no mapping. */
  map?: CodeMap;
  /** One pass length. Lane cards default to one cycle; teaching examples use 1–16. */
  cycles?: number;
  /** Repeat the requested range until paused or stopped; otherwise play one pass. */
  loop: boolean;
}

const DEFAULT_AUDITION_LOOP: LoopRange = { start: 0, end: 1 };
const auditionPassEnd = (cycle: number, range: LoopRange) =>
  (Math.floor(cycle / range.end) + 1) * range.end;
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
  const evaluated = useRef<{ id: string; code: string; map?: CodeMap } | null>(null);
  // Slider drags are sent at most once per animation frame, latest value per slider.
  const pendingSliders = useRef(new Map<SliderId, number>());
  const sliderFrame = useRef<number | null>(null);
  // The evaluation the player reported playing, and its code: highlights refer to it (#97). Delivered
  // to listeners directly, not through React state, as they can arrive every animation frame.
  const playingCode = useRef<{ id: string; code: string; map?: CodeMap } | null>(null);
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
  // Create's transport (#173). `held` is where a stopped or paused track starts; `anchor` is the last
  // clock, kept through errors (the old pattern plays on) so the position keeps moving.
  const [mode, setModeState] = useState<TransportMode>('stopped');
  const modeRef = useRef<TransportMode>('stopped');
  const [held, setHeldState] = useState(0);
  const heldRef = useRef(0);
  const sentFrom = useRef(0);
  const anchor = useRef<TrackClock | null>(null);
  const tempo = useRef<number | null>(null);
  const seeking = useRef<{ cycle: number; within: number; until: number } | null>(null);
  // The looped section. The player's clock counts on past its end; `songCycle` brings it back.
  const loopRef = useRef<LoopRange | null>(null);
  const sentLoop = useRef<LoopRange | null>(null);
  const [playedCode, setPlayedCode] = useState<string | null>(null);
  // A clip auditioned from the lane card (#219), kept apart from the track's `mode`: the seek bar
  // shows the track stopped meanwhile. Its clock is the audition's own.
  const [audition, setAuditionState] = useState<AuditionState | null>(null);
  const auditionRef = useRef<AuditionState | null>(null);
  const auditionClock = useRef<TrackClock | null>(null);
  const auditionRange = useRef<LoopRange>(DEFAULT_AUDITION_LOOP);
  // The lane card's Loop as the user last set it, and as the player last heard it: a toggle made while
  // an audition is starting is sent once it plays.
  const auditionLoopWanted = useRef(false);
  const auditionLoopSent = useRef(false);
  const [auditionError, setAuditionError] = useState<{ key: string; message: string } | null>(null);
  const setAudition = useCallback((next: AuditionState | null) => {
    auditionRef.current = next;
    if (!next) auditionClock.current = null;
    setAuditionState(next);
  }, []);
  const setMode = useCallback((next: TransportMode) => {
    modeRef.current = next;
    setModeState(next);
  }, []);
  const setHeld = useCallback((cycle: number) => {
    heldRef.current = cycle;
    setHeldState(cycle);
  }, []);
  /** Moves the playing track. Clocks from before the move are stale. */
  const sendSeek = useCallback(
    (cycle: number) => {
      const target = frameRef.current?.contentWindow;
      if (!target) return;
      setHeld(cycle);
      clock.current = null;
      anchor.current = null;
      seeking.current = { cycle, within: 1e-6, until: performance.now() + SEEK_SETTLE_MS };
      sendToPlayer(target, { v: 1, type: 'seek', cycle, loop: loopRef.current });
    },
    [setHeld],
  );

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
          if (auditionRef.current?.id === msg.id) {
            const a = auditionRef.current;
            playingCode.current = evaluated.current;
            setAudition({ ...a, mode: 'playing' });
            setStatus({ kind: 'audition', name: a.name, paused: false });
            setVisual(msg.visual === true);
            // Loop changed while it was starting: it is in its first pass, which ends at the next bar.
            const wanted = auditionLoopWanted.current;
            if (player && wanted !== auditionLoopSent.current) {
              auditionLoopSent.current = wanted;
              sendToPlayer(player, {
                v: 1,
                type: 'loop',
                loop: auditionRange.current,
                until: wanted ? null : auditionPassEnd(a.held, auditionRange.current),
              });
            }
            break;
          }
          if (evaluated.current?.id === msg.id) {
            playingCode.current = evaluated.current;
            setPlayedCode(evaluated.current.code);
            const started = modeRef.current !== 'playing';
            setMode('playing');
            // Moved while it was starting.
            if (
              started &&
              (heldRef.current !== sentFrom.current || loopRef.current !== sentLoop.current)
            )
              sendSeek(heldRef.current);
          }
          if (msg.id === takeId.current) setTakeStart({ id: msg.id, at: msg.at ?? null });
          setStatus({ kind: 'playing' });
          setVisual(msg.visual === true);
          break;
        case 'sliders': {
          const sent = evaluated.current;
          if (sent && sent.id === msg.id)
            setSliders({
              evalId: msg.id,
              code: sent.code,
              sliders: msg.sliders,
              ...(sent.map ? { toDoc: sent.map.toDoc } : {}),
            });
          break;
        }
        case 'highlight': {
          const playing = playingCode.current;
          if (playing && playing.id === msg.id)
            emitHighlights({
              evalId: playing.id,
              code: playing.code,
              ranges: msg.ranges,
              ...(playing.map ? { map: playing.map } : {}),
            });
          break;
        }
        case 'clock':
          if (auditionRef.current?.id === msg.id && auditionRef.current.mode === 'playing') {
            auditionClock.current = { at: msg.at, cycle: msg.cycle, cps: msg.cps };
            break;
          }
          // Only about the evaluation that is playing; anything else is stale.
          if (playingCode.current?.id === msg.id && modeRef.current === 'playing') {
            const waiting = seeking.current;
            if (
              waiting &&
              Math.abs(msg.cycle - waiting.cycle) > waiting.within &&
              performance.now() < waiting.until
            )
              break;
            seeking.current = null;
            clock.current = { at: msg.at, cycle: msg.cycle, cps: msg.cps };
            anchor.current = clock.current;
            tempo.current = msg.cps;
          }
          break;
        case 'paused':
          if (auditionRef.current?.id === msg.id) {
            const a = auditionRef.current;
            setAudition({ ...a, mode: 'paused', held: msg.cycle });
            setStatus({ kind: 'audition', name: a.name, paused: true });
            break;
          }
          if (playingCode.current?.id === msg.id && modeRef.current === 'playing') {
            clock.current = null;
            anchor.current = null;
            seeking.current = null;
            setHeld(msg.cycle);
            setMode('paused');
            setStatus({ kind: 'paused' });
          }
          break;
        case 'stopped':
          // An audition ends when it stops itself (`until`), or with anything else that stops sound,
          // except the `stop` sent just before it started.
          if (
            auditionRef.current &&
            (msg.id === auditionRef.current.id || auditionRef.current.mode !== 'starting')
          )
            setAudition(null);
          playingCode.current = null;
          clock.current = null;
          anchor.current = null;
          seeking.current = null;
          setMode('stopped');
          setTakeStart(null);
          emitHighlights(null);
          setStatus({ kind: 'ready' });
          setVisual(false);
          break;
        case 'error':
          if (msg.id !== undefined && auditionRef.current?.id === msg.id) {
            // Nothing plays: the stop sent before it ended everything else.
            if (msg.code !== 'audio_blocked') {
              setAuditionError({ key: auditionRef.current.key, message: msg.message });
              setAudition(null);
            }
          }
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
  }, [setMode, setHeld, sendSeek, setAudition]);

  const play = useCallback(
    /** `map`: the code isn't the document as typed (muted lanes): how its positions map to it. */
    (code: string, map?: CodeMap) => {
      const target = frameRef.current?.contentWindow;
      if (!target) return;
      // The track's Play ends an audition (#219): the clip's clock and one-bar loop aren't the track's.
      if (auditionRef.current) {
        setAudition(null);
        sendToPlayer(target, { v: 1, type: 'stop' });
      }
      setStatus({ kind: 'starting' });
      const id = `e${++seq.current}`;
      evaluated.current = map ? { id, code, map } : { id, code };
      const from = modeRef.current === 'playing' ? 0 : heldRef.current;
      const loop = modeRef.current === 'playing' ? null : loopRef.current;
      sentFrom.current = from;
      sentLoop.current = loop;
      sendToPlayer(target, {
        v: 1,
        type: 'evaluate',
        id,
        code,
        ...(from > 0 ? { from } : {}),
        ...(loop ? { loop } : {}),
      });
    },
    [setAudition],
  );

  /** Create: holds the playing track where it is (#173). `play` resumes it. */
  const pause = useCallback(() => {
    const target = frameRef.current?.contentWindow;
    if (target && modeRef.current === 'playing') sendToPlayer(target, { v: 1, type: 'pause' });
  }, []);

  /**
   * Create: moves the track to a cycle; when it isn't playing, the next Play or Resume starts there.
   * `loop` replaces the looped section.
   */
  const seek = useCallback(
    (cycle: number, loop: LoopRange | null = loopRef.current) => {
      loopRef.current = loop;
      if (modeRef.current === 'playing') sendSeek(cycle);
      else setHeld(cycle);
    },
    [sendSeek, setHeld],
  );

  /** Create: where the track is now. */
  const position = useCallback((): TrackPosition => {
    const a = anchor.current;
    if (modeRef.current !== 'playing' || !a) return { cycle: heldRef.current, cps: tempo.current };
    const elapsed = Math.max(0, (epochNow() - a.at) / 1000);
    return { cycle: songCycle(a.cycle + elapsed * a.cps, loopRef.current), cps: a.cps };
  }, []);

  /** Create: loops a section (from where the track is, if that is in it), or stops looping. */
  const setLoop = useCallback(
    (loop: LoopRange | null) => {
      const before = loopRef.current;
      if (before?.start === loop?.start && before?.end === loop?.end) return;
      const { cycle, cps } = position();
      if (modeRef.current !== 'playing') {
        loopRef.current = loop;
        if (loop && !inLoop(heldRef.current, loop)) setHeld(loop.start);
        return;
      }
      loopRef.current = loop;
      if (loop && !inLoop(cycle, loop)) {
        sendSeek(loop.start);
        return;
      }
      const a = anchor.current;
      if (a && cps !== null && a.cycle + ((epochNow() - a.at) / 1000) * a.cps - cycle > 0.5) {
        // It has gone round: the player moves its clock back to the song's place, and so does this.
        clock.current = null;
        anchor.current = { at: epochNow(), cycle, cps };
        seeking.current = { cycle, within: 1 + cps, until: performance.now() + SEEK_SETTLE_MS };
      }
      const target = frameRef.current?.contentWindow;
      if (target) sendToPlayer(target, { v: 1, type: 'loop', loop });
    },
    [position, sendSeek, setHeld],
  );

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
  const preview = useCallback(
    (group: GroupId, name: string) => {
      const target = frameRef.current?.contentWindow;
      if (!target) return;
      const id = `p${++seq.current}`;
      // A preview replaces whatever plays, an audition included (#219).
      setAudition(null);
      previewId.current = id;
      setPreviewing({ id, group, name });
      setStatus({ kind: 'starting' });
      sendToPlayer(target, { v: 1, type: 'preview', id, group, name });
    },
    [setAudition],
  );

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
  const playTake = useCallback(
    (take: TakeToPlay) => {
      const target = frameRef.current?.contentWindow;
      if (!target) return null;
      const id = `k${++seq.current}`;
      takeId.current = id;
      setAudition(null);
      previewId.current = null;
      setPreviewing(null);
      setTakeStart(null);
      setStatus({ kind: 'starting' });
      sendToPlayer(target, { v: 1, type: 'take', id, ...take });
      return id;
    },
    [setAudition],
  );

  const stop = useCallback(() => {
    // Late replies about a preview the user stopped (e.g. one still loading) are stale from now on.
    previewId.current = null;
    takeId.current = null;
    setTakeStart(null);
    setAudition(null);
    setMode('stopped');
    // Stop while looping goes back to the loop's start, to hear it again.
    setHeld(loopRef.current?.start ?? 0);
    // The next track may have another tempo.
    tempo.current = null;
    anchor.current = null;
    seeking.current = null;
    const target = frameRef.current?.contentWindow;
    if (target) sendToPlayer(target, { v: 1, type: 'stop' });
  }, [setMode, setHeld, setAudition]);

  /**
   * Auditions a clip alone (#219, spec §10). Anything playing stops first, the track included, as a
   * preview does; the same clip paused resumes where it was, with the code as it is now.
   */
  const playAudition = useCallback(
    (req: AuditionRequest) => {
      const target = frameRef.current?.contentWindow;
      if (!target) return;
      const current = auditionRef.current;
      const resume = current?.key === req.key && current.mode === 'paused';
      const from = resume ? current.held : 0;
      if (!resume) {
        // One sound at a time: whatever plays stops. A playing or paused track goes back to bar 1, or
        // its looped section's start, as with its Stop; a stopped one keeps the start the user chose.
        if (modeRef.current !== 'stopped') {
          setMode('stopped');
          setHeld(loopRef.current?.start ?? 0);
          tempo.current = null;
          anchor.current = null;
          seeking.current = null;
        }
        previewId.current = null;
        takeId.current = null;
        setTakeStart(null);
        sendToPlayer(target, { v: 1, type: 'stop' });
      }
      const id = `e${++seq.current}`;
      const cycles = Math.max(1, Math.min(16, Math.trunc(req.cycles ?? 1)));
      const range: LoopRange = { start: 0, end: cycles };
      auditionRange.current = range;
      evaluated.current = { id, code: req.code, ...(req.map ? { map: req.map } : {}) };
      auditionLoopWanted.current = req.loop;
      auditionLoopSent.current = req.loop;
      setAuditionError(null);
      setAudition({ id, key: req.key, name: req.name, mode: 'starting', held: from });
      setStatus({ kind: 'starting' });
      sendToPlayer(target, {
        v: 1,
        type: 'evaluate',
        id,
        code: req.code,
        ...(from > 0 ? { from } : {}),
        loop: range,
        ...(req.loop ? {} : { until: auditionPassEnd(from, range) }),
      });
    },
    [setAudition, setMode, setHeld],
  );

  /** Holds the audition where it is; `playAudition` with the same clip resumes it. */
  const pauseAudition = useCallback(() => {
    const target = frameRef.current?.contentWindow;
    if (target && auditionRef.current?.mode === 'playing')
      sendToPlayer(target, { v: 1, type: 'pause' });
  }, []);

  /** Loop on: the playing audition repeats. Off: it stops at the end of the pass it is in. */
  const setAuditionLoop = useCallback((on: boolean) => {
    auditionLoopWanted.current = on;
    const target = frameRef.current?.contentWindow;
    const a = auditionRef.current;
    // While it starts, the change waits for `playing`; paused or stopped, the next Play carries it.
    if (!target || a?.mode !== 'playing') return;
    auditionLoopSent.current = on;
    const c = auditionClock.current;
    const now = c ? c.cycle + Math.max(0, (epochNow() - c.at) / 1000) * c.cps : a.held;
    sendToPlayer(target, {
      v: 1,
      type: 'loop',
      loop: auditionRange.current,
      until: on ? null : auditionPassEnd(now, auditionRange.current),
    });
  }, []);

  /** Ends the audition, if there is one (the lane card closed, #219). */
  const stopAudition = useCallback(() => {
    if (!auditionRef.current) return;
    setAudition(null);
    setStatus({ kind: 'ready' });
    const target = frameRef.current?.contentWindow;
    if (target) sendToPlayer(target, { v: 1, type: 'stop' });
  }, [setAudition]);

  return {
    frameRef,
    status,
    catalog,
    previewing,
    previewId: previewing?.id ?? null,
    visual,
    sliders,
    play,
    pause,
    seek,
    setLoop,
    position,
    mode,
    held,
    playedCode,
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
    audition,
    auditionError,
    playAudition,
    pauseAudition,
    setAuditionLoop,
    stopAudition,
  };
}
