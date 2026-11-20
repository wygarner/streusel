import type { PatternSummary, TrackSection, TrackSummary } from '@streusel/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, type ClientErrorCode } from '../../api/client';
import { withOperatorToken, type AskForToken } from '../../api/operator-token';
import { listPatterns, listTracks } from '../../api/tracks';
import { logTrackFailure } from './messages';

export type ListState<T> =
  | { status: 'loading' }
  | { status: 'ready'; tracks: T[] }
  | { status: 'error'; code: ClientErrorCode };

export type TrackListState = ListState<TrackSummary>;

/**
 * Loads a saved list while `enabled`: when it becomes enabled, whenever `version` changes while
 * enabled, and on `reload()`. A disabled list (a hidden tab) makes no requests.
 */
function useSavedList<T>(
  load: () => Promise<T[]>,
  version: number,
  ask: AskForToken,
  enabled: boolean,
) {
  const [state, setState] = useState<ListState<T>>({ status: 'loading' });
  const latest = useRef(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  const fetchList = useCallback(async () => {
    const id = ++latest.current;
    try {
      const tracks = await withOperatorToken(() => loadRef.current(), ask);
      if (id === latest.current) setState({ status: 'ready', tracks });
    } catch (e) {
      if (id !== latest.current) return;
      const code = e instanceof ApiError ? e.code : 'network';
      logTrackFailure('list', code);
      setState({ status: 'error', code });
    }
  }, [ask]);

  useEffect(() => {
    if (enabled) void fetchList();
  }, [fetchList, version, enabled]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    void fetchList();
  }, [fetchList]);

  return { state, reload };
}

export function useTrackList(
  section: Exclude<TrackSection, 'patterns'>,
  version: number,
  ask: AskForToken,
  enabled = true,
) {
  return useSavedList(() => listTracks(section), version, ask, enabled);
}

export function usePatternList(version: number, ask: AskForToken, enabled = true) {
  return useSavedList<PatternSummary>(listPatterns, version, ask, enabled);
}
