// Minimal local types for the Strudel packages (they ship none). Player-only: the parent app may not
// import these modules at all (eslint no-restricted-imports).

declare module '@strudel/core' {
  export function evalScope(...modules: unknown[]): Promise<unknown[]>;
  export interface Pattern {
    queryArc(begin: number, end: number): unknown[];
  }
  export const Pattern: { prototype: Pattern };
  /** A pattern whose value is read from `accessor` on every query (used for sliders). */
  export function ref(accessor: () => unknown): Pattern;
}

declare module '@strudel/draw' {
  export function getDrawContext(id?: string, options?: unknown): CanvasRenderingContext2D | null;
  export function cleanupDraw(clearScreen?: boolean, id?: string): void;
  export class Drawer {
    constructor(
      onDraw: (haps: never[], time: number, drawer: never, painters: never[]) => void,
      drawTime: number[],
    );
    drawTime: number[];
    /** The events the drawer keeps for the current window (including ones from the previous pattern). */
    visibleHaps: unknown[];
    /** The last frame's time; null makes the next frame start afresh. */
    lastFrame: number | null;
    start(scheduler: unknown): void;
    stop(): void;
    invalidate(scheduler?: unknown): void;
  }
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
  export function registerWidgetType(type: string): void;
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
    scheduler: unknown;
  }
  export function webaudioRepl(options: {
    transpiler: (code: string, options?: unknown) => { output: string };
    onEvalError?: (err: unknown) => void;
    afterEval?: (result: { meta?: { widgets?: unknown[] } }) => void;
    onToggle?: (started: boolean) => void;
    /** Wraps each evaluated pattern before it plays. */
    editPattern?: (pattern: import('@strudel/core').Pattern) => import('@strudel/core').Pattern;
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
  /** superdough's sound lookup (lower-cased name). Keys (#100) starts held notes through `onTrigger`. */
  export function getSound(name: string):
    | {
        onTrigger: (
          t: number,
          value: Record<string, unknown>,
          onended: () => void,
          cps: number,
        ) => Promise<
          | {
              node: AudioNode;
              stop?: (time: number) => void;
              nodes?: { source?: (AudioScheduledSourceNode | undefined)[] };
            }
          | undefined
        >;
      }
    | undefined;
  /** Connects a node to superdough's output, where patterns' sounds go. */
  export function connectToDestination(input: AudioNode, channels?: number[]): void;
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
