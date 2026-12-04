/** True on Apple platforms, where the editor's "Mod" key is Cmd rather than Ctrl. */
export const isMac = () => /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '');
