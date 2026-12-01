// The looped section (#173's follow-up). Shared by the app and the player; imports nothing.

/** Cycles `[start, end)`, whole numbers. */
export interface LoopRange {
  start: number;
  end: number;
}

export const inLoop = (cycle: number, loop: LoopRange): boolean =>
  cycle >= loop.start && cycle < loop.end;

/**
 * Where in the song a running clock is: past the loop's end the clock keeps counting while the song
 * goes round.
 */
export function songCycle(cycle: number, loop: LoopRange | null): number {
  if (!loop || cycle < loop.end) return cycle;
  return loop.start + ((cycle - loop.start) % (loop.end - loop.start));
}
