// Keys (#100) audio inside the sandboxed player: held notes, release on key-off, and metronome clicks.
// superdough fixes a note's length when it starts and has no note-off, so a held note starts the sound
// directly (`getSound(s).onTrigger`, as superdough itself does) with a long cap, routes it through a
// per-voice gain, and on release ramps that gain down and stops the sources. See player-sandbox.md.
import { MAX_KEYS_VOICES } from '../protocol/player';

/** A note held longer than this is released anyway (a lost key-off can't drone forever). */
export const MAX_HOLD_SECONDS = 20;
/** How far ahead of the audio clock a note starts: enough for a loaded sample's async lookup. */
export const KEY_LEAD_SECONDS = 0.01;
/** The lead for the one retry of a note the sampler dropped (its buffer was still loading). */
export const KEY_RETRY_LEAD_SECONDS = 0.05;
/** Release time constant: the gain falls to ~1% in 5 × this. */
export const RELEASE_SECONDS = 0.04;
const RELEASE_END = RELEASE_SECONDS * 6;
/** superdough's default `gain` (0.8) through its default gain curve: keys sound as loud as `note().s()`. */
const VOICE_GAIN = 0.8;

interface SoundHandle {
  node: AudioNode;
  stop?: (time: number) => void;
  nodes?: { source?: (AudioScheduledSourceNode | undefined)[] };
}
type OnTrigger = (
  t: number,
  value: Record<string, unknown>,
  onended: () => void,
  cps: number,
) => Promise<SoundHandle | undefined> | SoundHandle | undefined;

export interface KeysDeps {
  ctx: BaseAudioContext;
  getSound(name: string): { onTrigger: OnTrigger } | undefined;
  connectToDestination(node: AudioNode): void;
}

interface Voice {
  gain: GainNode;
  handle: SoundHandle;
  timer: ReturnType<typeof setTimeout>;
  released: boolean;
}

export interface SampleLoop {
  /** Fractions of the decoded sample buffer, matching SuperDough's loop controls. */
  begin: number;
  end: number;
}

/** Held Keys notes, by voice id. */
export class KeysVoices {
  private readonly voices = new Map<number, Voice>();
  /** Bumped per key-on, so a key-off that arrives while its note is still starting releases it. */
  private readonly generation = new Map<number, number>();
  /** Voices released while their note was still starting. */
  private readonly pendingOff = new Set<number>();

  constructor(private readonly deps: KeysDeps) {}

  get size(): number {
    return this.voices.size;
  }

  /** Starts `midi` on `voice` with a loaded sound now. Resolves false when the sound is unknown. */
  async on(
    voice: number,
    sound: string,
    midi: number,
    options: { loop?: SampleLoop } = {},
  ): Promise<boolean> {
    const previous = this.voices.get(voice);
    if (previous) {
      this.voices.delete(voice);
      release(previous, this.deps.ctx.currentTime);
    }
    this.pendingOff.delete(voice);
    const gen = (this.generation.get(voice) ?? 0) + 1;
    this.generation.set(voice, gen);
    const entry = this.deps.getSound(sound);
    if (!entry) return false;
    while (this.voices.size >= MAX_KEYS_VOICES) {
      const oldest = this.voices.keys().next().value as number;
      this.off(oldest);
    }
    const { ctx } = this.deps;
    const trigger = (lead: number) =>
      entry.onTrigger(
        ctx.currentTime + lead,
        {
          s: sound,
          note: midi,
          duration: MAX_HOLD_SECONDS,
          ...(options.loop && {
            loop: true,
            loopBegin: options.loop.begin,
            loopEnd: options.loop.end,
          }),
        },
        () => undefined,
        0.5,
      );
    // superdough's sampler drops a note whose start has passed once its buffer resolves, so the
    // start is a few ms ahead; a note dropped anyway (its buffer was still loading) gets one retry.
    let handle = await trigger(KEY_LEAD_SECONDS);
    if (!handle && this.generation.get(voice) === gen)
      handle = await trigger(KEY_RETRY_LEAD_SECONDS);
    if (!handle) return true;
    const gain = ctx.createGain();
    gain.gain.value = VOICE_GAIN;
    handle.node.connect(gain);
    this.deps.connectToDestination(gain);
    const timer = setTimeout(() => this.off(voice), MAX_HOLD_SECONDS * 1000);
    const held: Voice = { gain, handle, timer, released: false };
    this.voices.set(voice, held);
    // Released (or replaced) while the sound was starting: let it sound only as a short note.
    if (this.generation.get(voice) !== gen || this.pendingOff.delete(voice)) this.off(voice);
    return true;
  }

  /** Releases `voice`: a short fade, then its sources stop and its nodes disconnect. */
  off(voice: number): void {
    const held = this.voices.get(voice);
    if (!held) {
      // A key-off can overtake its key-on while the sound is still starting (awaiting onTrigger).
      if (this.generation.has(voice)) this.pendingOff.add(voice);
      return;
    }
    this.voices.delete(voice);
    release(held, this.deps.ctx.currentTime);
  }

  /** Releases every held note. */
  allOff(): void {
    for (const voice of [...this.voices.keys()]) this.off(voice);
    this.pendingOff.clear();
    for (const voice of this.generation.keys()) this.generation.set(voice, -1);
  }
}

function release(held: Voice, now: number): void {
  if (held.released) return;
  held.released = true;
  clearTimeout(held.timer);
  const param = held.gain.gain;
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.setTargetAtTime(0, now, RELEASE_SECONDS);
  const end = now + RELEASE_END;
  try {
    held.handle.stop?.(end);
  } catch {
    // already stopped
  }
  // Soundfont handles' stop() is a no-op; stop their buffer sources directly.
  for (const source of held.handle.nodes?.source ?? []) {
    try {
      source?.stop(end);
    } catch {
      // already stopped
    }
  }
  setTimeout(
    () => {
      try {
        held.gain.disconnect();
      } catch {
        // already disconnected
      }
    },
    (RELEASE_END + 0.05) * 1000,
  );
}

/**
 * Converts an epoch time in ms (the parent's `performance.timeOrigin + performance.now()` clock, which
 * this document shares) to the AudioContext time at which a sound scheduled now would be *heard* then.
 */
export function epochToContextTime(
  ctx: Pick<AudioContext, 'currentTime' | 'getOutputTimestamp'> & {
    outputLatency?: number;
    baseLatency?: number;
  },
  epochMs: number,
  nowEpochMs: number = performance.timeOrigin + performance.now(),
): number {
  const stamp = ctx.getOutputTimestamp?.();
  if (stamp && stamp.performanceTime && stamp.contextTime !== undefined) {
    const stampEpoch = performance.timeOrigin + stamp.performanceTime;
    return stamp.contextTime + (epochMs - stampEpoch) / 1000;
  }
  const latency = (ctx.outputLatency ?? 0) + (ctx.baseLatency ?? 0);
  return ctx.currentTime + (epochMs - nowEpochMs) / 1000 - latency;
}

/**
 * The inverse of `epochToContextTime` (#119): the epoch ms at which a sound scheduled for AudioContext
 * time `contextTime` is heard.
 */
export function contextTimeToEpoch(
  ctx: Pick<AudioContext, 'currentTime' | 'getOutputTimestamp'> & {
    outputLatency?: number;
    baseLatency?: number;
  },
  contextTime: number,
  nowEpochMs: number = performance.timeOrigin + performance.now(),
): number {
  const stamp = ctx.getOutputTimestamp?.();
  if (stamp && stamp.performanceTime && stamp.contextTime !== undefined) {
    const stampEpoch = performance.timeOrigin + stamp.performanceTime;
    return stampEpoch + (contextTime - stamp.contextTime) * 1000;
  }
  const latency = (ctx.outputLatency ?? 0) + (ctx.baseLatency ?? 0);
  return nowEpochMs + (contextTime - ctx.currentTime + latency) * 1000;
}

export const METRONOME_LEAD_LIMIT_MS = 5_000;
/** A continuous metronome schedules clicks this far ahead, checking this often (#119). */
export const METRONOME_HORIZON_SECONDS = 0.2;
export const METRONOME_TICK_MS = 100;

/** Metronome clicks: short sine blips, the first beat of each 4/4 bar higher and louder. */
export class Metronome {
  private nodes = new Set<OscillatorNode>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly ctx: AudioContext) {}

  /**
   * Schedules clicks from `startAt` (epoch ms): `beats` of them, or, without `beats`, continuously until
   * `stop()` (#119). Returns false (and schedules nothing) when `startAt` is in the past or more than 5 s
   * ahead.
   */
  start(
    startAt: number,
    bpm: number,
    beats?: number,
    now = performance.timeOrigin + performance.now(),
  ): boolean {
    this.stop();
    if (startAt < now - 50 || startAt > now + METRONOME_LEAD_LIMIT_MS) return false;
    const first = epochToContextTime(this.ctx, startAt, now);
    const beat = 60 / bpm;
    if (beats !== undefined) {
      for (let i = 0; i < beats; i++)
        this.click(Math.max(this.ctx.currentTime, first + i * beat), i);
      return true;
    }
    let next = 0;
    const tick = () => {
      const horizon = this.ctx.currentTime + METRONOME_HORIZON_SECONDS;
      for (let t = first + next * beat; t <= horizon; t = first + ++next * beat) {
        // A late tick skips clicks already past rather than bunching them up.
        if (t >= this.ctx.currentTime - 0.02) this.click(Math.max(this.ctx.currentTime, t), next);
      }
    };
    tick();
    this.timer = setInterval(tick, METRONOME_TICK_MS);
    return true;
  }

  private click(t: number, index: number): void {
    const accent = index % 4 === 0;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.value = accent ? 1760 : 1320;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(accent ? 0.5 : 0.3, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);
    osc.onended = () => {
      gain.disconnect();
      this.nodes.delete(osc);
    };
    this.nodes.add(osc);
  }

  /** Whether clicks are running continuously. */
  get running(): boolean {
    return this.timer !== null;
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    for (const osc of this.nodes) {
      try {
        osc.stop();
      } catch {
        // already stopped
      }
    }
    this.nodes.clear();
  }
}
