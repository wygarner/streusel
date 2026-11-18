// @strudel/transpiler ships no types. Only what the eval's parse check uses.
declare module '@strudel/transpiler' {
  export function transpiler(code: string, options?: unknown): { output: string };
}
