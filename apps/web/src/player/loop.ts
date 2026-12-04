// Looping a section, inside the pattern: Strudel's clock keeps counting and the pattern it queries goes
// round, so the loop point is exact and piano rolls show it coming.
import * as core from '@strudel/core';
import type { LoopRange } from '../protocol/loop';

interface Fraction {
  add(n: number): Fraction;
  sub(n: number): Fraction;
  valueOf(): number;
}
interface Span {
  begin: Fraction;
  end: Fraction;
  withTime(f: (t: Fraction) => Fraction): Span;
}
interface State {
  span: Span;
  setSpan(span: Span): State;
  setControls(controls: Record<string, unknown>): State;
}
interface Hap {
  whole?: Span;
  part: Span;
  withSpan(f: (span: Span) => Span): Hap;
}
interface Queryable {
  query(state: State): Hap[];
}
const { Pattern, TimeSpan, Fraction } = core as unknown as {
  Pattern: new (query: (state: State) => Hap[]) => core.Pattern;
  TimeSpan: new (begin: Fraction, end: Fraction) => Span;
  Fraction: (n: number) => Fraction;
};

let loop: LoopRange | null = null;
export const getLoop = (): LoopRange | null => loop;
export function setLoop(next: LoopRange | null): void {
  loop = next;
}

/** The clock cycle at which the playing evaluation stops, or null (#219: a clip audition played once). */
let until: number | null = null;
export const getUntil = (): number | null => until;
export function setUntil(next: number | null): void {
  until = next;
}

/** The pattern with nothing starting at or after `until`, so a last pass can't run on into the next. */
export function bounded(pattern: core.Pattern): core.Pattern {
  const source = pattern as unknown as Queryable;
  return new Pattern((state) => {
    const haps = source.query(state);
    if (until === null) return haps;
    const end = until;
    return haps.filter((hap) => (hap.whole ?? hap.part).begin.valueOf() < end);
  });
}

/** The pattern as it sounds with whatever loop is set when it is queried. */
export function looped(pattern: core.Pattern): core.Pattern {
  const source = pattern as unknown as Queryable;
  return new Pattern((state) => {
    if (!loop || state.span.end.valueOf() <= loop.end) return source.query(state);
    const { start, end } = loop;
    const length = end - start;
    const haps: Hap[] = [];
    let begin = state.span.begin;
    let first = true;
    do {
      const pass = Math.max(0, Math.floor((begin.valueOf() - start) / length));
      const shift = pass * length;
      const passEnd = end + shift;
      const stop = state.span.end.valueOf() < passEnd ? state.span.end : Fraction(passEnd);
      const part = new TimeSpan(begin.sub(shift), stop.sub(shift));
      // `onPaint` painters collect in the controls: once per query, not once per pass.
      const query = first ? state.setSpan(part) : state.setSpan(part).setControls({ painters: [] });
      for (const hap of source.query(query))
        haps.push(shift ? hap.withSpan((span) => span.withTime((t) => t.add(shift))) : hap);
      begin = stop;
      first = false;
    } while (begin.valueOf() < state.span.end.valueOf());
    return haps;
  });
}
