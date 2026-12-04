import { CAPTURE_WINDOW_MS, type CapturedEvent, type TrackClock } from '@streusel/pattern-gen';

/** The most events the buffer keeps, oldest dropped first, so memory stays bounded (#119). */
export const MAX_CAPTURE_EVENTS = 2048;

/** What Record takes: the notes, and the window they were captured in (epoch ms). */
export interface CaptureSnapshot {
  events: CapturedEvent[];
  /** The window's start: `to − 30 s`. */
  from: number;
  /** When Record was pressed. */
  to: number;
}

/**
 * The last 30 seconds of Keys playing (#119): note events only, never audio, in memory only. It is never
 * written to storage, sent anywhere or logged; the drawer drops it when it closes. A note's window is
 * its press: one pressed more than 30 s ago is dropped even if still held.
 */
export class CaptureBuffer {
  private events: CapturedEvent[] = [];
  /** Notes still held, by MIDI number. */
  private open = new Map<number, CapturedEvent>();
  private pausedState = false;

  get paused(): boolean {
    return this.pausedState;
  }

  /** Pausing stops new presses being kept; releases still end notes already kept. */
  setPaused(paused: boolean): void {
    this.pausedState = paused;
  }

  /** A key pressed at `at` (epoch ms), with the track's clock when the file is playing. */
  noteOn(midi: number, at: number, clock: TrackClock | null): void {
    // The same note pressed again (e.g. by another chord) ends its earlier one.
    const previous = this.open.get(midi);
    if (previous && previous.off === null) previous.off = at;
    this.open.delete(midi);
    if (this.pausedState) return;
    const event: CapturedEvent = { midi, on: at, off: null, clock };
    this.events.push(event);
    this.open.set(midi, event);
    this.prune(at);
  }

  noteOff(midi: number, at: number): void {
    const event = this.open.get(midi);
    if (event && event.off === null) event.off = at;
    this.open.delete(midi);
  }

  /** Drops notes pressed before the window, and the oldest beyond the cap. */
  prune(now: number): void {
    const cutoff = now - CAPTURE_WINDOW_MS;
    let drop = 0;
    while (drop < this.events.length && this.events[drop]!.on < cutoff) drop++;
    drop = Math.max(drop, this.events.length - MAX_CAPTURE_EVENTS);
    if (drop <= 0) return;
    for (const gone of this.events.splice(0, drop)) {
      if (this.open.get(gone.midi) === gone) this.open.delete(gone.midi);
    }
  }

  clear(): void {
    this.events = [];
    this.open.clear();
  }

  /** How many notes the window holds now. */
  size(now: number): number {
    this.prune(now);
    return this.events.length;
  }

  /** How much of the window has playing in it, in ms (from the oldest kept press to now). */
  filled(now: number): number {
    this.prune(now);
    const first = this.events[0];
    return first ? Math.min(CAPTURE_WINDOW_MS, now - first.on) : 0;
  }

  /**
   * A copy of the window at `now`: notes still held end at `now`. Later playing never changes it, and a
   * press stamped after `now` (clocks that disagree) is left out, so a clip can never reach past it.
   */
  snapshot(now: number): CaptureSnapshot {
    this.prune(now);
    return {
      events: this.events
        .filter((e) => e.on <= now)
        .map((e) => ({ ...e, off: Math.min(e.off ?? now, now) })),
      from: now - CAPTURE_WINDOW_MS,
      to: now,
    };
  }
}
