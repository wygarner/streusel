// Minimal local types for the Strudel packages (they ship none). Player-only: the parent app may not
// import these modules at all (eslint no-restricted-imports).

declare module '@strudel/core' {
  export function evalScope(...modules: unknown[]): Promise<unknown[]>;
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

declare module '@strudel/webaudio' {
  export interface Repl {
    evaluate(code: string): Promise<unknown>;
    stop(): void;
  }
  export function webaudioRepl(options: {
    transpiler: (code: string, options?: unknown) => { output: string };
    onEvalError?: (err: unknown) => void;
  }): Repl;
  export function getAudioContext(): AudioContext;
  export function initAudio(options?: unknown): Promise<void>;
  export function registerSynthSounds(): void;
  export function samples(map: string | Record<string, string[]>, baseUrl?: string): Promise<void>;
}
