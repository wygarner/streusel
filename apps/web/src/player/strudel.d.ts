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
  export interface SoundRegistration {
    data?: {
      type?: string;
      samples?: string[] | Record<string, string[]>;
      tables?: string[];
      fonts?: string[];
    };
  }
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
  export function registerZZFXSounds(): void;
  export function samples(
    map: string | Record<string, string | string[] | Record<string, string | string[]>>,
    baseUrl?: string,
    options?: { prebake?: boolean; tag?: string },
  ): Promise<void>;
  export function aliasBank(aliases: Record<string, string | string[]>): Promise<void>;
  export const soundMap: { get(): Record<string, SoundRegistration> };
  export function loadBuffer(
    url: string,
    context: AudioContext,
    label?: string,
    index?: number,
  ): Promise<AudioBuffer>;
}

declare module '@strudel/soundfonts' {
  export function registerSoundfonts(): void;
  export function setSoundfontUrl(url: string): void;
  export function getFontBufferSource(
    name: string,
    value: { note: string | number } | { freq: number },
    context: AudioContext,
  ): Promise<AudioBufferSourceNode>;
}
