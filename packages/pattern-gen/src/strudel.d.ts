// Minimal local types for the Strudel packages, which ship none. Only what this package uses.

declare module '@strudel/core' {
  export interface Fractionish {
    valueOf(): number;
  }
  export interface Hap {
    whole: { begin: Fractionish; end: Fractionish } | undefined;
    value: unknown;
    hasOnset(): boolean;
  }
  export interface Pattern {
    queryArc(begin: number, end: number): Hap[];
  }
  /** The Pattern class itself; the headless evaluator adds no-op visual methods to its prototype. */
  export const Pattern: { prototype: Pattern };
  export function evalScope(...modules: unknown[]): Promise<unknown[]>;
  export function evaluate(
    code: string,
    transpiler?: (code: string, options?: unknown) => { output: string },
  ): Promise<{ pattern: unknown }>;
  export function noteToMidi(note: string): number;
}

declare module '@strudel/mini' {
  const mini: Record<string, unknown>;
  export = mini;
}

declare module '@strudel/tonal' {
  const tonal: Record<string, unknown>;
  export = tonal;
}

declare module '@strudel/transpiler' {
  export function transpiler(code: string, options?: unknown): { output: string };
}
