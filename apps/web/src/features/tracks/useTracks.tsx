import type { TrackSection, TrackSummary } from '@streusel/shared';
import { useCallback, useRef, useState } from 'react';
import { ApiError, type ClientErrorCode } from '../../api/client';
import { withOperatorToken, type AskForToken } from '../../api/operator-token';
import {
  createLibraryTrack,
  createPattern,
  deleteTrack,
  getTrack,
  overwriteLibraryTrack,
  renameTrack,
} from '../../api/tracks';
import { navigate, ROUTE_PATHS } from '../../lib/router';
import { logTrackFailure, trackErrorMessage } from './messages';
import { NameDialog, type NameRequest } from './NameDialog';
import { importCopyName, trackName } from './names';
import { useConfirm } from './useConfirm';

/**
 * What the editor holds. Lives in the shell, never in the URL or browser storage (task brief E13).
 * - `new`: never saved.
 * - `import-copy`: opened from Imports. Unsaved by definition: saving makes a new Library track.
 * - `library`: a saved Library track; `savedCode` is what the file holds.
 */
export type CurrentTrack =
  | { kind: 'new' }
  | { kind: 'import-copy'; importName: string }
  | { kind: 'library'; name: string; savedCode: string };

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
export function useTracks({ ask, starterCode }: { ask: AskForToken; starterCode: string }) {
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

  const codeRef = useRef(code);
  codeRef.current = code;
  const dirty = isDirty(current, code, starterCode);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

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
            confirmLabel: 'Discard changes',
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
            const track = await withOperatorToken(() => createLibraryTrack(name, saving), ask);
            setCurrent({ kind: 'library', name: track.name, savedCode: saving });
            setStatus({ text: `Saved to Library as “${track.name}”.`, error: false });
            bump();
            return null;
          } catch (e) {
            return fail('create', e);
          }
        },
      });
    },
    [ask, bump, fail],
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
      await withOperatorToken(() => overwriteLibraryTrack(current.name, saving), ask);
      setCurrent({ ...current, savedCode: saving });
      setStatus({ text: 'Saved.', error: false });
      bump();
    } catch (e) {
      const code = fail('overwrite', e);
      // Deleted or renamed elsewhere: keep the code, and the next Save asks for a name.
      if (code === 'not_found') setCurrent({ kind: 'new' });
      setStatus({ text: trackErrorMessage(code), error: true });
    }
  }, [ask, bump, createInLibrary, current, fail]);

  const newTrack = useCallback(async () => {
    if (!(await confirmDiscard())) return;
    setCode(starterCode);
    setCurrent({ kind: 'new' });
    setStatus(null);
    loaded();
  }, [confirmDiscard, loaded, starterCode]);

  /** Loads a saved track into Create (a copy, for an import) and goes there. Never plays it. */
  const open = useCallback(
    async (section: TrackSection, name: string): Promise<ClientErrorCode | null> => {
      if (!(await confirmDiscard())) return null;
      try {
        const track = await withOperatorToken(() => getTrack(section, name), ask);
        setCode(track.code);
        setCurrent(
          section === 'imports'
            ? { kind: 'import-copy', importName: track.name }
            : { kind: 'library', name: track.name, savedCode: track.code },
        );
        setStatus(null);
        loaded();
        navigate(ROUTE_PATHS.create);
        return null;
      } catch (e) {
        return fail('open', e);
      }
    },
    [ask, confirmDiscard, fail, loaded],
  );

  /** Opens code that isn't saved anywhere (a conversion whose save failed) as a new track. */
  const openUnsaved = useCallback(
    async (source: string) => {
      if (!(await confirmDiscard())) return;
      setCode(source);
      setCurrent({ kind: 'new' });
      setStatus(null);
      loaded();
      navigate(ROUTE_PATHS.create);
    },
    [confirmDiscard, loaded],
  );

  /** Saves `selection` (exact text) as a new pattern. Patterns are write-once: no overwrite (C2). */
  const savePattern = useCallback(
    (selection: string) => {
      if (!selection) return;
      setNameRequest({
        title: 'Save as pattern',
        description: 'Saves the selected code to Patterns, so you can insert it into any track.',
        submitLabel: 'Save pattern',
        initialName: suggestPatternName(selection),
        onSubmit: async (name) => {
          try {
            const pattern = await withOperatorToken(() => createPattern(name, selection), ask);
            setStatus({ text: `Saved pattern “${pattern.name}”.`, error: false });
            bump();
            return null;
          } catch (e) {
            return fail('create', e);
          }
        },
      });
    },
    [ask, bump, fail],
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
            const track = await withOperatorToken(() => renameTrack(section, name, newName), ask);
            setCurrent((c) =>
              section === 'library' && c.kind === 'library' && c.name === name
                ? { ...c, name: track.name }
                : section === 'imports' && c.kind === 'import-copy' && c.importName === name
                  ? { ...c, importName: track.name }
                  : c,
            );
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
    [ask, bump, fail],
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
        await withOperatorToken(() => deleteTrack(section, name), ask);
        // The editor keeps its code, but it's no longer saved anywhere.
        setCurrent((c) =>
          section === 'library' && c.kind === 'library' && c.name === name ? { kind: 'new' } : c,
        );
        bump();
        return null;
      } catch (e) {
        return fail('delete', e);
      }
    },
    [ask, bump, confirm, fail],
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

  return {
    code,
    setCode: editCode,
    current,
    dirty,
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
    dialogs,
  };
}

export type Tracks = ReturnType<typeof useTracks>;
