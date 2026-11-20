import type { TrackSection, TrackSummary } from '@streusel/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, type ClientErrorCode } from '../../api/client';
import { withOperatorToken, type AskForToken } from '../../api/operator-token';
import { listTracks } from '../../api/tracks';
import { logTrackFailure } from './messages';

export type TrackListState =
  | { status: 'loading' }
  | { status: 'ready'; tracks: TrackSummary[] }
  | { status: 'error'; code: ClientErrorCode };

/** Loads a section's list on mount, whenever `version` changes, and on `reload()`. */
export function useTrackList(section: TrackSection, version: number, ask: AskForToken) {
  const [state, setState] = useState<TrackListState>({ status: 'loading' });
  const latest = useRef(0);

  const load = useCallback(async () => {
    const id = ++latest.current;
    try {
      const tracks = await withOperatorToken(() => listTracks(section), ask);
      if (id === latest.current) setState({ status: 'ready', tracks });
    } catch (e) {
      if (id !== latest.current) return;
      const code = e instanceof ApiError ? e.code : 'network';
      logTrackFailure('list', code);
      setState({ status: 'error', code });
    }
  }, [ask, section]);

  useEffect(() => {
    void load();
  }, [load, version]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  return { state, reload };
}
