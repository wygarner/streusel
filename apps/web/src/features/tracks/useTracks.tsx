import type { TrackSection, TrackSummary } from '@streusel/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, type ClientErrorCode } from '../../api/client';
import {
  createLibraryTrack,
  createPattern,
  deleteTrack,
  getTrack,
  listTracks,
  overwriteLibraryTrack,
  renameTrack,
} from '../../api/tracks';
import {
  createPath,
  navigate,
  navigationSettled,
  replace,
  routeFromPath,
  type CreateTarget,
} from '../../lib/router';
import { logTrackFailure, trackErrorMessage } from './messages';
import { NameDialog, type NameRequest } from './NameDialog';
import { importCopyName, trackName } from './names';
import { useConfirm } from './useConfirm';
import {
  resolveTrackToken,
  sectionFromTrackToken,
  trackToken,
  type UrlTrackSection,
} from './track-url';

/**
 * What the editor holds. Code and names live in the shell, never in the URL or browser storage;
 * saved items carry only their content-free navigation token.
 * - `new`: never saved.
 * - `import-copy`: opened from Imports. Unsaved by definition: saving makes a new Library track.
 * - `library`: a saved Library track; `savedCode` is what the file holds.
 */
export type CurrentTrack =
  | { kind: 'new' }
  | { kind: 'import-copy'; importName: string; token: string }
  | { kind: 'library'; name: string; savedCode: string; token: string };

export type TrackUrlState = 'idle' | 'loading' | 'not-found' | 'error';

export interface TrackStatus {
  text: string;
  error: boolean;
}

export function isDirty(current: CurrentTrack, code: string, starter: string): boolean {
  if (current.kind === 'library') return code !== current.savedCode;
  if (current.kind === 'import-copy') return true;
  return code !== starter && code.trim() !== '';
}

const codeOf = (e: unknown): ClientErrorCode => (e instanceof ApiError ? e.code : 'network');

/** The first word in the selection (e.g. `note` for `note("c3")`), or '' (task brief step 14). */
export function suggestPatternName(selection: string): string {
  return /\p{L}[\p{L}\p{N}_-]*/u.exec(selection)?.[0].slice(0, 100) ?? '';
}

/**
 * The editor's code and current track, and every track action (saved-tracks task brief, subtasks
 * 9–10). Track names and code are never logged: failures log the action and API error code only.
 */
export function useTracks({
  starterCode,
  createTarget,
  createActive,
}: {
  starterCode: string;
  createTarget: CreateTarget;
  createActive: boolean;
}) {
  const [code, setCode] = useState(starterCode);
  const [current, setCurrent] = useState<CurrentTrack>({ kind: 'new' });
  const [status, setStatus] = useState<TrackStatus | null>(null);
  /** Bumped after every change on the server, so visible lists refetch. */
  const [savedVersion, setSavedVersion] = useState(0);
  /**
   * Bumped whenever a different document is loaded (Open, New, open unsaved). The editor clears its
   * undo history on it (#46 C13), and later the chat clears its conversation.
   */
  const [loadId, setLoadId] = useState(0);
  const loaded = useCallback(() => setLoadId((n) => n + 1), []);
  /** Imports auto-saved while the app has been open: shown with a "New" badge. Memory only. */
  const [newImports, setNewImports] = useState<ReadonlySet<string>>(new Set());
  const [nameRequest, setNameRequest] = useState<NameRequest | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [urlState, setUrlState] = useState<TrackUrlState>('idle');
  const [urlRetry, setUrlRetry] = useState(0);
  const urlRequest = useRef(0);
  const previousTarget = useRef<CreateTarget>(createTarget);

  const codeRef = useRef(code);
  codeRef.current = code;
  const currentRef = useRef(current);
  currentRef.current = current;
  const dirty = isDirty(current, code, starterCode);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const loadIdRef = useRef(loadId);
  loadIdRef.current = loadId;
  const openRequest = useRef(0);

  const bump = useCallback(() => setSavedVersion((v) => v + 1), []);

  const editCode = useCallback((next: string) => {
    setCode(next);
    setStatus(null);
  }, []);

  /** True when it's fine to replace the editor: nothing unsaved, or the user agreed to discard it. */
  const confirmDiscard = useCallback(
    () =>
      dirtyRef.current
        ? confirm({
            title: 'Discard unsaved changes?',
            description: 'The track in Create has changes that aren’t saved. They’ll be lost.',
            confirmLabel: 'Leave without saving',
            cancelLabel: 'Stay',
            destructive: true,
          })
        : Promise.resolve(true),
    [confirm],
  );

  const fail = useCallback((action: string, e: unknown): ClientErrorCode => {
    const code = codeOf(e);
    logTrackFailure(action, code);
    return code;
  }, []);

  const resetDocument = useCallback(() => {
    setCode(starterCode);
    setCurrent({ kind: 'new' });
    setStatus(null);
    loaded();
  }, [loaded, starterCode]);

  useEffect(() => {
    if (!createActive) return;
    const prior = previousTarget.current;
    previousTarget.current = createTarget;

    if (createTarget.kind === 'base') {
      // A track URL still loading is no longer wanted (#167).
      urlRequest.current += 1;
      setUrlState('idle');
      if (prior.kind !== 'base') resetDocument();
      return;
    }

    if (createTarget.kind === 'invalid') {
      urlRequest.current += 1;
      resetDocument();
      setUrlState('not-found');
      return;
    }

    if (currentRef.current.kind !== 'new' && currentRef.current.token === createTarget.token) {
      setUrlState('idle');
      return;
    }

    const generation = ++urlRequest.current;
    resetDocument();
    setUrlState('loading');
    const load = async () => {
      const section = sectionFromTrackToken(createTarget.token);
      if (!section) {
        if (urlRequest.current === generation) setUrlState('not-found');
        return;
      }
      try {
        const match = await resolveTrackToken(createTarget.token, await listTracks(section));
        if (!match) {
          if (urlRequest.current === generation) setUrlState('not-found');
          return;
        }
        const track = await getTrack(section, match.name);
        if (urlRequest.current !== generation) return;
        setCode(track.code);
        setCurrent(
          section === 'imports'
            ? { kind: 'import-copy', importName: track.name, token: createTarget.token }
            : {
                kind: 'library',
                name: track.name,
                savedCode: track.code,
                token: createTarget.token,
              },
        );
        setStatus(null);
        setUrlState('idle');
        loaded();
      } catch (error) {
        if (urlRequest.current !== generation) return;
        const errorCode = codeOf(error);
        if (errorCode === 'not_found') setUrlState('not-found');
        else {
          logTrackFailure('url-open', errorCode);
          setUrlState('error');
        }
      }
    };
    void load();
  }, [
    createActive,
    createTarget.kind,
    createTarget.kind === 'track' ? createTarget.token : '',
    loaded,
    resetDocument,
    urlRetry,
  ]);

  const createInLibrary = useCallback(
    (initialName: string) => {
      setNameRequest({
        title: 'Save track',
        description: 'Saved tracks go to Library, as a .js file on the machine running Streusel.',
        submitLabel: 'Save',
        initialName,
        onSubmit: async (name) => {
          const saving = codeRef.current;
          try {
            const track = await createLibraryTrack(name, saving);
            const token = await trackToken('library', track.name);
            setCurrent({ kind: 'library', name: track.name, savedCode: saving, token });
            setStatus({ text: `Saved to Library as “${track.name}”.`, error: false });
            bump();
            replace(createPath(token));
            return null;
          } catch (e) {
            return fail('create', e);
          }
        },
      });
    },
    [bump, fail],
  );

  /** Save: overwrite the current Library track, or ask for a name and create one. Never plays. */
  const save = useCallback(async () => {
    if (current.kind !== 'library') {
      createInLibrary(
        current.kind === 'import-copy' ? importCopyName(current.importName) : trackName(),
      );
      return;
    }
    const saving = codeRef.current;
    try {
      await overwriteLibraryTrack(current.name, saving);
      setCurrent({ ...current, savedCode: saving });
      setStatus({ text: 'Saved.', error: false });
      bump();
    } catch (e) {
      const code = fail('overwrite', e);
      // Deleted or renamed elsewhere: keep the code, and the next Save asks for a name.
      if (code === 'not_found') {
        setCurrent({ kind: 'new' });
        previousTarget.current = { kind: 'base' };
        if (routeFromPath(window.location.pathname) === 'create') replace(createPath());
      }
      setStatus({ text: trackErrorMessage(code), error: true });
    }
  }, [bump, createInLibrary, current, fail]);

  const newTrack = useCallback(async () => {
    if (!(await confirmDiscard())) return;
    setCode(starterCode);
    setCurrent({ kind: 'new' });
    setStatus(null);
    loaded();
    previousTarget.current = { kind: 'base' };
    replace(createPath());
  }, [confirmDiscard, loaded, starterCode]);

  /**
   * Loads a saved track into Create (a copy, for an import) and goes there. Never plays it. The user
   * can keep working while it loads (#165): a later Open replaces this one, going to another page
   * cancels it, and unsaved work it hasn't already asked about is never replaced without asking.
   */
  const open = useCallback(
    async (section: TrackSection, name: string): Promise<ClientErrorCode | null> => {
      if (!(await confirmDiscard())) return null;
      const request = ++openRequest.current;
      const from = routeFromPath(window.location.pathname);
      // The unsaved work the user has agreed to lose, if any.
      const unsaved = () =>
        dirtyRef.current ? { code: codeRef.current, loadId: loadIdRef.current } : null;
      let agreed = unsaved();
      try {
        const track = await getTrack(section, name);
        const urlSection = section as UrlTrackSection;
        const token = await trackToken(urlSection, track.name);
        for (;;) {
          await navigationSettled();
          if (openRequest.current !== request) return null;
          const route = routeFromPath(window.location.pathname);
          if (route !== from && route !== 'create') return null;
          const now = unsaved();
          if (!now || (agreed?.code === now.code && agreed.loadId === now.loadId)) break;
          if (!(await confirmDiscard())) return null;
          agreed = now;
        }
        // This track is newer than a track URL still loading (#167).
        urlRequest.current += 1;
        setUrlState('idle');
        setCode(track.code);
        setCurrent(
          section === 'imports'
            ? { kind: 'import-copy', importName: track.name, token }
            : { kind: 'library', name: track.name, savedCode: track.code, token },
        );
        setStatus(null);
        loaded();
        previousTarget.current = { kind: 'track', token };
        await navigate(createPath(token), { bypassGuard: true });
        return null;
      } catch (e) {
        return fail('open', e);
      }
    },
    [confirmDiscard, fail, loaded],
  );

  /** Opens code that isn't saved anywhere (a conversion whose save failed) as a new track. */
  const openUnsaved = useCallback(
    async (source: string) => {
      if (!(await confirmDiscard())) return;
      setCode(source);
      setCurrent({ kind: 'new' });
      setStatus(null);
      loaded();
      previousTarget.current = { kind: 'base' };
      await navigate(createPath(), { bypassGuard: true });
    },
    [confirmDiscard, loaded],
  );

  /**
   * Saves `selection` (exact text) as a new pattern. Patterns are write-once: no overwrite (C2).
   * Keys clips (#119) pass their own `description` and an `onSaved` told once the pattern exists.
   */
  const savePattern = useCallback(
    (selection: string, options: { description?: string; onSaved?(): void } = {}) => {
      if (!selection) return;
      setNameRequest({
        title: 'Save as pattern',
        description:
          options.description ??
          'Saves the selected code to Patterns, so you can insert it into any track.',
        submitLabel: 'Save pattern',
        initialName: suggestPatternName(selection),
        onSubmit: async (name) => {
          try {
            const pattern = await createPattern(name, selection);
            setStatus({ text: `Saved pattern “${pattern.name}”.`, error: false });
            bump();
            options.onSaved?.();
            return null;
          } catch (e) {
            return fail('create', e);
          }
        },
      });
    },
    [bump, fail],
  );

  const rename = useCallback(
    (section: TrackSection, name: string) => {
      setNameRequest({
        title: 'Rename track',
        description:
          section === 'library'
            ? 'The file on disk is renamed too.'
            : `Renaming ${section === 'imports' ? 'an import' : 'a pattern'} doesn’t change its code.`,
        submitLabel: 'Rename',
        initialName: name,
        onSubmit: async (newName) => {
          try {
            const track = await renameTrack(section, name, newName);
            const open = currentRef.current;
            const matches =
              (section === 'library' && open.kind === 'library' && open.name === name) ||
              (section === 'imports' && open.kind === 'import-copy' && open.importName === name);
            if (matches) {
              const token = await trackToken(section as UrlTrackSection, track.name);
              setCurrent(
                open.kind === 'library'
                  ? { ...open, name: track.name, token }
                  : { ...open, importName: track.name, token },
              );
              if (routeFromPath(window.location.pathname) === 'create') replace(createPath(token));
            }
            setNewImports((set) =>
              set.has(name) ? new Set([...set].map((n) => (n === name ? track.name : n))) : set,
            );
            bump();
            return null;
          } catch (e) {
            return fail('rename', e);
          }
        },
      });
    },
    [bump, fail],
  );

  const remove = useCallback(
    async (section: TrackSection, name: string): Promise<ClientErrorCode | null> => {
      const ok = await confirm({
        title: `Delete “${name}”?`,
        description:
          'Its .js file is removed from the machine running Streusel. This can’t be undone.',
        confirmLabel: 'Delete',
        destructive: true,
      });
      if (!ok) return null;
      try {
        await deleteTrack(section, name);
        // The editor keeps its code, but it's no longer saved anywhere.
        const open = currentRef.current;
        const removedCurrent =
          (section === 'library' && open.kind === 'library' && open.name === name) ||
          (section === 'imports' && open.kind === 'import-copy' && open.importName === name);
        if (removedCurrent) {
          setCurrent({ kind: 'new' });
          previousTarget.current = { kind: 'base' };
          if (routeFromPath(window.location.pathname) === 'create') replace(createPath());
        }
        bump();
        return null;
      } catch (e) {
        return fail('delete', e);
      }
    },
    [bump, confirm, fail],
  );

  /** Called by the conversion when it saves an import. */
  const importSaved = useCallback(
    (track: TrackSummary | null) => {
      if (track) setNewImports((set) => new Set(set).add(track.name));
      bump();
    },
    [bump],
  );

  const dialogs = (
    <>
      <NameDialog request={nameRequest} onClose={() => setNameRequest(null)} />
      {confirmDialog}
    </>
  );

  const startNewFromUrl = useCallback(() => {
    urlRequest.current += 1;
    previousTarget.current = { kind: 'base' };
    resetDocument();
    setUrlState('idle');
    replace(createPath());
  }, [resetDocument]);

  return {
    code,
    setCode: editCode,
    current,
    dirty,
    urlState,
    status,
    savedVersion,
    loadId,
    newImports,
    savePattern,
    save,
    newTrack,
    open,
    openUnsaved,
    rename,
    remove,
    importSaved,
    confirmLeave: confirmDiscard,
    retryUrl: () => setUrlRetry((value) => value + 1),
    startNewFromUrl,
    dialogs,
  };
}

export type Tracks = ReturnType<typeof useTracks>;
