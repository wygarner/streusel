import { generatePattern } from '@streusel/pattern-gen';
import type { JobStatusResponse, TrackSummary } from '@streusel/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, createJob, getConversionStatus, getJob } from '../../api/client';
import { createImportTrack } from '../../api/tracks';
import { importName } from '../tracks/names';
import type { FailureCode, Stage } from './messages';

export type ConversionState =
  | { phase: 'idle' }
  | { phase: 'running'; stage: Stage; reconnecting: boolean }
  /** Saved to Imports. `track` is null when the API says this job was already imported. */
  | { phase: 'saved'; track: TrackSummary | null }
  /**
   * Converted, but saving to Imports failed. `source` is the generated code, kept only in memory so
   * the user can still open or download it (product doc: the result is never silently lost).
   */
  | { phase: 'save_failed'; code: FailureCode; source: string }
  | { phase: 'failed'; code: FailureCode };

export type ConversionAvailability = 'checking' | 'ready' | 'disabled' | 'not_set_up';

export interface ConversionTimings {
  pollMs: number;
  /** Waits after consecutive network failures while polling; the last value repeats. */
  backoffMs: readonly number[];
  /** Consecutive network failures before giving up. */
  maxNetworkFailures: number;
}

export const DEFAULT_TIMINGS: ConversionTimings = {
  pollMs: 2000,
  backoffMs: [2000, 4000, 8000, 15000],
  maxNetworkFailures: 12,
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function runningStage(job: JobStatusResponse): Stage {
  if (job.status === 'queued') return 'queued';
  return job.stage ?? 'separating';
}

/** Client-side log line: error codes and job ID only. Never the filename, size, token or code. */
function logFailure(code: FailureCode, jobId?: string) {
  console.warn('[streusel] conversion failed', { code, jobId });
}

/** Client-side log line for a failed auto-save: the API error code and job ID only. */
function logSaveFailure(code: FailureCode, jobId: string) {
  console.warn('[streusel] import save failed', { code, jobId });
}

interface PendingSave {
  jobId: string;
  name: string;
  source: string;
}

export function useConversion(opts: {
  /** Called after a conversion is saved to Imports (null: it already was), so lists can refresh. */
  onSaved?: (track: TrackSummary | null) => void;
  timings?: ConversionTimings;
  /** Status is checked when Imports is visible, not from unrelated pages. */
  enabled?: boolean;
}) {
  const { onSaved, timings = DEFAULT_TIMINGS, enabled = true } = opts;
  const [state, setState] = useState<ConversionState>({ phase: 'idle' });
  const [availability, setAvailability] = useState<ConversionAvailability>('checking');
  const runId = useRef(0);
  const pending = useRef<PendingSave | null>(null);
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;
  useEffect(
    () => () => {
      runId.current++; // unmount: stop any polling loop
    },
    [],
  );

  const checkAvailability = useCallback(async () => {
    setAvailability('checking');
    try {
      setAvailability((await getConversionStatus()).state);
    } catch {
      // Upload remains server-gated; allowing a try here surfaces the ordinary network error.
      setAvailability('ready');
    }
  }, []);

  useEffect(() => {
    if (enabled) void checkAvailability();
  }, [checkAvailability, enabled]);

  /** Saves a finished conversion to Imports: one retry after a network error, then `save_failed`. */
  const save = useCallback(
    async (run: number, toSave: PendingSave) => {
      const alive = () => runId.current === run;
      pending.current = toSave;
      setState({ phase: 'running', stage: 'saving', reconnecting: false });
      for (let attempt = 0; ; attempt++) {
        try {
          const track = await createImportTrack({
            jobId: toSave.jobId,
            name: toSave.name,
            code: toSave.source,
          });
          if (!alive()) return;
          pending.current = null;
          setState({ phase: 'saved', track });
          onSavedRef.current?.(track);
          return;
        } catch (e) {
          if (!alive()) return;
          const code: FailureCode = e instanceof ApiError ? e.code : 'network';
          if (code === 'already_imported') {
            pending.current = null;
            setState({ phase: 'saved', track: null });
            onSavedRef.current?.(null);
            return;
          }
          if (code === 'network' && attempt === 0) {
            await sleep(timings.backoffMs[0] ?? timings.pollMs);
            continue;
          }
          logSaveFailure(code, toSave.jobId);
          setState({ phase: 'save_failed', code, source: toSave.source });
          return;
        }
      }
    },
    [timings],
  );

  const start = useCallback(
    async (file: Blob) => {
      const run = ++runId.current;
      const alive = () => runId.current === run;
      const fail = (code: FailureCode, jobId?: string) => {
        if (!alive()) return;
        logFailure(code, jobId);
        setState({ phase: 'failed', code });
      };
      setState({ phase: 'running', stage: 'uploading', reconnecting: false });

      let jobId: string;
      try {
        jobId = await createJob(file);
      } catch (e) {
        const code = e instanceof ApiError ? e.code : 'network';
        if (code === 'conversion_not_set_up' || code === 'conversion_disabled') {
          setAvailability(code === 'conversion_not_set_up' ? 'not_set_up' : 'disabled');
          setState({ phase: 'idle' });
          return;
        }
        return fail(code);
      }

      let failures = 0;
      for (;;) {
        if (!alive()) return;
        let job: JobStatusResponse;
        try {
          job = await getJob(jobId);
          failures = 0;
        } catch (e) {
          if (
            e instanceof ApiError &&
            e.code === 'network' &&
            failures < timings.maxNetworkFailures
          ) {
            failures++;
            if (!alive()) return;
            setState((s) => (s.phase === 'running' ? { ...s, reconnecting: true } : s));
            const i = Math.min(failures - 1, timings.backoffMs.length - 1);
            await sleep(timings.backoffMs[i] ?? timings.pollMs);
            continue;
          }
          return fail(e instanceof ApiError ? e.code : 'network', jobId);
        }
        if (!alive()) return;

        if (job.status === 'failed') return fail(job.error ?? 'worker_failed', jobId);
        if (job.status === 'expired') return fail('expired', jobId);
        if (job.status === 'succeeded') {
          setState({ phase: 'running', stage: 'generating', reconnecting: false });
          let code: string;
          try {
            code = generatePattern(job.result).code;
          } catch {
            return fail('pattern_failed', jobId);
          }
          if (!alive()) return;
          // The name comes from the clock, never from the uploaded file.
          await save(run, { jobId, name: importName(), source: code });
          return;
        }
        setState({ phase: 'running', stage: runningStage(job), reconnecting: false });
        await sleep(timings.pollMs);
      }
    },
    [save, timings],
  );

  /** Tries the failed auto-save again with the same job, name and code. */
  const retrySave = useCallback(async () => {
    const toSave = pending.current;
    if (!toSave) return;
    await save(++runId.current, toSave);
  }, [save]);

  const reset = useCallback(() => {
    runId.current++;
    pending.current = null;
    setState({ phase: 'idle' });
  }, []);

  return { state, availability, checkAvailability, start, retrySave, reset };
}
