import { useRef, useState, type FormEvent } from 'react';
import { Alert } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { cn } from '../../lib/utils';
import { generateStreaming, GenerationError, type GenerationFailure } from './generate';
import { keyStore } from './keyStore';

export const GENERATION_MESSAGES: Record<GenerationFailure, string> = {
  no_key: 'Add your Anthropic API key first.',
  auth: 'Anthropic rejected that key. Check it, or clear it and add another.',
  rate_limit: 'Anthropic is rate-limiting this key. Wait a moment and try again.',
  network: 'Couldn’t reach Anthropic. Check your connection.',
  refusal: 'The model declined this request. Try rewording it.',
  aborted: 'Stopped.',
  api: 'Anthropic returned an error. Try again.',
};

type Mode = 'new' | 'edit';

/**
 * AI generation with the user's own key. Prompts and completions go browser → Anthropic only and are
 * not kept anywhere: no history, no storage. Output lands in the editor; it never plays by itself.
 */
export function AiPanel({ code, onCode }: { code: string; onCode: (code: string) => void }) {
  const [hasKey, setHasKey] = useState(keyStore.has);
  const [keyDraft, setKeyDraft] = useState('');
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<Mode>('new');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [previous, setPrevious] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const canEdit = code.trim().length > 0;
  const effectiveMode: Mode = canEdit ? mode : 'new';

  const saveKey = (e: FormEvent) => {
    e.preventDefault();
    if (!keyDraft.trim()) return;
    keyStore.set(keyDraft);
    setKeyDraft('');
    setHasKey(true);
  };

  const clearKey = () => {
    keyStore.clear();
    setHasKey(false);
    setMessage(null);
  };

  const generate = async (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || busy) return;
    const before = code;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setMessage(null);
    try {
      const input =
        effectiveMode === 'edit'
          ? ({ mode: 'edit', prompt, currentCode: before } as const)
          : ({ mode: 'new', prompt } as const);
      const result = await generateStreaming(input, { onCode, signal: controller.signal });
      onCode(result.code);
      setPrevious(before);
      setMessage(
        result.truncated
          ? { text: 'The output was cut off. Check the end of the code.', error: true }
          : { text: 'Done. Review the code, then press Play.', error: false },
      );
    } catch (err) {
      const kind = err instanceof GenerationError ? err.kind : 'api';
      if (kind === 'aborted') setPrevious(before);
      // Category only: never the key, prompt, completion or provider response body.
      if (kind !== 'aborted') console.warn('[streusel] AI generation failed', { kind });
      setMessage({ text: GENERATION_MESSAGES[kind], error: kind !== 'aborted' });
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  return (
    <div className="mb-4 space-y-3 rounded-md border border-border bg-muted/50 p-4">
      <h3 className="text-sm font-semibold">Write with AI</h3>

      {hasKey ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">
            Anthropic key saved in this browser. It’s sent only to api.anthropic.com.
          </span>
          <Button size="sm" variant="outline" onClick={clearKey}>
            Clear key
          </Button>
        </div>
      ) : (
        <form onSubmit={saveKey} className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <label htmlFor="anthropic-key" className="mb-1 block text-sm font-medium">
              Anthropic API key
            </label>
            <Input
              id="anthropic-key"
              type="password"
              autoComplete="off"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              placeholder="sk-ant-…"
            />
          </div>
          <Button type="submit" size="sm" disabled={!keyDraft.trim()}>
            Save key
          </Button>
          <p className="w-full text-xs text-muted-foreground">
            Stored only in this browser and sent only to Anthropic. Streusel’s server never sees it,
            your prompts, or the results.
          </p>
        </form>
      )}

      <form onSubmit={(e) => void generate(e)} className="space-y-2">
        <fieldset className="flex gap-4 text-sm" disabled={busy}>
          <legend className="sr-only">Mode</legend>
          {(
            [
              ['new', 'New track from prompt'],
              ['edit', 'Edit current pattern'],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              className={cn(
                'flex items-center gap-1.5',
                value === 'edit' && !canEdit && 'opacity-50',
              )}
            >
              <input
                type="radio"
                name="ai-mode"
                value={value}
                checked={effectiveMode === value}
                disabled={value === 'edit' && !canEdit}
                onChange={() => setMode(value)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <label htmlFor="ai-prompt" className="sr-only">
          Prompt
        </label>
        <textarea
          id="ai-prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={2}
          disabled={busy}
          placeholder={
            effectiveMode === 'edit'
              ? 'e.g. add an open hi-hat on the off-beats'
              : 'e.g. a mellow lo-fi beat at 85 BPM with a sawtooth bassline'
          }
          className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        />
        <div className="flex flex-wrap items-center gap-2">
          {busy ? (
            <Button type="button" variant="outline" onClick={() => abort.current?.abort()}>
              Stop generating
            </Button>
          ) : (
            <Button type="submit" disabled={!hasKey || !prompt.trim()}>
              Generate
            </Button>
          )}
          {previous !== null && !busy && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                onCode(previous);
                setPrevious(null);
                setMessage(null);
              }}
            >
              Restore previous code
            </Button>
          )}
          {busy && (
            <span className="text-sm text-muted-foreground" role="status">
              Writing…
            </span>
          )}
          {message && !message.error && (
            <span className="text-sm text-muted-foreground" role="status">
              {message.text}
            </span>
          )}
        </div>
        {message?.error && <Alert>{message.text}</Alert>}
      </form>
    </div>
  );
}
