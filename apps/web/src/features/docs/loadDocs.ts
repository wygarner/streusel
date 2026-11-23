// `@streusel/strudel-docs` (bundled Strudel docs, API reference and the songs index), loaded once as
// its own chunk: on the agent's first docs or songs lookup (#54 A14) or when the Reference tab first
// opens (#88). Both share this loader, so the chunk is fetched at most once.
type Docs = typeof import('@streusel/strudel-docs');
let docs: Promise<Docs> | null = null;

export function loadDocs(): Promise<Docs> {
  docs ??= import('@streusel/strudel-docs').catch((e: unknown) => {
    docs = null;
    throw e;
  });
  return docs;
}
