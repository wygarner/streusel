import { generatePattern } from '@streusel/pattern-gen';
import type { JobStatusResponse } from '@streusel/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, createJob, getJob } from '../../api/client';
import { withOperatorToken, type AskForToken } from '../../api/operator-token';
import type { FailureCode, Stage } from './messages';

export type ConversionState =
  | { phase: 'idle' }
  | { phase: 'running'; stage: Stage; reconnecting: boolean }
  | { phase: 'ready' }
  | { phase: 'failed'; code: FailureCode };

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

export function useConversion(opts: {
  ask: AskForToken;
  onSource: (code: string) => void;
  timings?: ConversionTimings;
}) {
  const { ask, onSource, timings = DEFAULT_TIMINGS } = opts;
  const [state, setState] = useState<ConversionState>({ phase: 'idle' });
  const runId = useRef(0);
  useEffect(
    () => () => {
      runId.current++; // unmount: stop any polling loop
    },
    [],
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
        jobId = await withOperatorToken(() => createJob(file), ask);
      } catch (e) {
        return fail(e instanceof ApiError ? e.code : 'network');
      }

      let failures = 0;
      for (;;) {
        if (!alive()) return;
        let job: JobStatusResponse;
        try {
          job = await withOperatorToken(() => getJob(jobId), ask);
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
          onSource(code);
          setState({ phase: 'ready' });
          return;
        }
        setState({ phase: 'running', stage: runningStage(job), reconnecting: false });
        await sleep(timings.pollMs);
      }
    },
    [ask, onSource, timings],
  );

  const reset = useCallback(() => {
    runId.current++;
    setState({ phase: 'idle' });
  }, []);

  return { state, start, reset };
}
