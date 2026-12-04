import { javascript } from '@codemirror/lang-javascript';
import { getSearchQuery, setSearchQuery } from '@codemirror/search';
import {
  Annotation,
  Compartment,
  EditorState,
  Transaction,
  type Extension,
} from '@codemirror/state';
import { EditorView, basicSetup } from 'codemirror';
import type { TextChange } from '@streusel/prompts';
import {
  changeMarks,
  clearMarks,
  currentMarks,
  goToMark,
  marksFor,
  PULSE_MS,
  flashMarks,
  marksField,
  setMarks,
} from './change-marks';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { SliderId } from '../../protocol/player';
import type { SliderSet, SubscribeHighlights } from '../player/usePlayer';
import { hoverDocsBase, hoverDocsPointer, type HoverDocsHandlers } from './hover-docs';
import { findWidget } from './find-widget';
import { playbackHighlights, setHighlights } from './playback-highlights';
import { streuselHighlighting } from './highlight-style';
import { markHeadings, markSectionFolding } from './mark-headings';
import { minimap as minimapExtension } from './minimap';
import { AddLaneDialog, PlaylistMenu } from './PlaylistMenu';
import { playlistBars, type PlaylistBarsHandlers, type PlaylistMenuRequest } from './playlist-bars';
import { playlistScroll } from './playlist-scroll';
import { mutedField, playlistMute } from './playlist-mute';
import { playlistSteps } from './playlist-steps';
import { laneStandard } from './lane-standard';
import { playlistField } from './playlist-section';
import {
  mapKey,
  playlistMap,
  playlistTransport,
  refreshTransport,
  type PlaylistTransport,
} from './playlist-transport';
import type { SongMap } from '../player/songMap';
import { stickyDefinition } from './sticky-definition';
import { definitionCard } from './definition-card';
import {
  auditionViewField,
  laneCard,
  setAuditionView,
  type AuditionHandlers,
  type AuditionView,
} from './lane-card';
import type { AuditionState } from '../player/usePlayer';
import { codeNavigation } from './go-to-definition';
import {
  formatSliderValue,
  setSliders,
  sliderEdit,
  sliderField,
  sliderWidgets,
  type SliderHandlers,
} from './slider-widgets';
import { soundInsertion, type SoundToInsert } from './sound-insertion';

/**
 * What the workspace can do to the editor (#46, task brief C10–C13). Every change made through here
 * is one undo step at most, and AI streaming leaves no history until it is committed.
 */
export interface EditorHandle {
  /** Inserts code at the cursor (or over the selection) as one undo step; never splices mid-line. */
  insert(code: string): void;
  /**
   * Inserts a sound from the Sounds tab at the cursor so the code stays valid (see `soundInsertion`),
   * as one undo step. Returns the text inserted, or null when nothing was.
   */
  insertSound(sound: SoundToInsert): string | null;
  /** The selected text, or '' when nothing is selected. */
  getSelection(): string;
  focus(): void;
  /** Starts an AI change: remembers the document and makes the editor read-only. */
  beginAi(): void;
  /** Shows streamed AI code. Adds nothing to the undo history. */
  streamAi(code: string): void;
  /**
   * Ends an AI change as exactly one undo step from the starting document to `code`. With `changes`
   * (targeted edits, #171, in the starting document's positions) only those ranges are touched, so the
   * cursor, scroll, sliders and highlights elsewhere stay put.
   */
  commitAi(code: string, changes?: readonly TextChange[]): PlacedMark[];
  /** Ends an AI change by restoring the starting document. Adds nothing to the history. */
  cancelAi(): void;
  /** True when the user changed the document after the last committed AI change. */
  editedSinceLastAi(): boolean;
  /** Replaces the whole document as one undo step (Revert, so the revert itself can be undone). */
  replace(code: string): void;
  /** Scrolls to an AI change mark, puts the cursor there and pulses it (#180). False when it's gone. */
  goToMark(id: number): boolean;
  /** Removes every AI change mark. */
  clearMarks(): void;
}

/** The lane card's audition controls (#219): Create's player state and its requests. */
export interface AuditionControls extends Omit<AuditionView, 'state'> {
  state: AuditionState | null;
  play(request: Parameters<AuditionHandlers['play']>[0]): void;
  pause(): void;
  stop(): void;
  setLoop(on: boolean): void;
}

/** Where an AI change was marked (#180): one per targeted change, in the order given. */
export interface PlacedMark {
  id: number;
  /** 1-based lines in the document right after the change. */
  fromLine: number;
  toLine: number;
  /** The change only removed text. */
  removed: boolean;
}

/** Marks changes the app makes itself (sync, streaming, restore), as opposed to user edits. */
const fromApp = Annotation.define<boolean>();

/** Where `code` goes and what's added around it so it sits on its own lines (C12). */
export function insertion(
  doc: string,
  from: number,
  to: number,
  code: string,
): { from: number; to: number; insert: string; cursor: number } {
  if (from !== to) return { from, to, insert: code, cursor: from + code.length };
  const lineStart = doc.lastIndexOf('\n', from - 1) + 1;
  const before = from > lineStart && doc.slice(lineStart, from).trim() !== '' ? '\n' : '';
  const atEnd = from === doc.length;
  const after = code.endsWith('\n') || atEnd ? '' : '\n';
  const insert = `${before}${code}${after}`;
  return { from, to, insert, cursor: from + before.length + code.length };
}

/**
 * Plain CodeMirror with JavaScript highlighting. @strudel/codemirror is not used: it bundles Strudel's
 * evaluator, and the parent app must never be able to run pattern code.
 */
export function CodeEditor({
  value,
  onChange,
  label,
  resetKey,
  onSelectionChange,
  ref,
  className,
  sliders,
  onSlider,
  highlights,
  hoverDocs = true,
  onOpenReference,
  onMarksChange,
  minimap = true,
  audition,
  transport,
  onPlaylistMap,
  onMutesChange,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  /** Changing it replaces the document and clears undo history (a different track was loaded, C13). */
  resetKey?: number;
  /** Called with whether any text is selected. */
  onSelectionChange?: (hasSelection: boolean) => void;
  ref?: Ref<EditorHandle>;
  className?: string;
  /** Sliders in the code the player last evaluated: shown as draggable controls (#68). */
  sliders?: SliderSet | null;
  /** A dragged slider's value, to send to the player. */
  onSlider?: (sliderId: SliderId, value: number) => void;
  /** What the player is sounding now (#97): marked in the code while it plays. */
  highlights?: SubscribeHighlights;
  /** Pointer hover docs on (#178). The keyboard shortcut works either way. */
  hoverDocs?: boolean;
  /** Opens a function in the Reference tab, from a hover docs card. */
  onOpenReference?: (name: string) => void;
  /** The ids of the AI change marks still in the file, whenever they change (#180). */
  onMarksChange?: (ids: readonly number[]) => void;
  /** The minimap on the right (#197). Off at phone width. */
  minimap?: boolean;
  /** Auditioning clips from the lane card (#219): the player's state, and what the card may ask. */
  audition?: AuditionControls;
  /** Create's transport, shown in the playlist section's header (#173): seek strip and Loop section. */
  transport?: PlaylistTransport;
  /** The playlist section's sections and bars whenever they change; null without a playlist section. */
  onPlaylistMap?: (map: SongMap | null) => void;
  /** The lanes muted with the playlist's speaker buttons, whenever they change (session only). */
  onMutesChange?: (lanes: readonly string[]) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const extensions = useRef<Extension[]>([]);
  const readOnly = useRef(new Compartment());
  const hoverCompartment = useRef(new Compartment());
  const [announcement, setAnnouncement] = useState('');
  const onOpenReferenceRef = useRef(onOpenReference);
  onOpenReferenceRef.current = onOpenReference;
  const hoverHandlers = useRef<HoverDocsHandlers>({
    openReference: (name) => onOpenReferenceRef.current?.(name),
    announce: (text) => setAnnouncement(text),
  });
  /** The editor's slider handlers, set when the view is created; the lane card's code uses them too (#219). */
  const sliderHandlers = useRef<SliderHandlers | null>(null);
  const laneCardSliders: SliderHandlers = {
    drag: (...args) => sliderHandlers.current?.drag(...args),
  };
  // The lane card's audition requests go to whatever the latest props say (#219).
  const auditionRef = useRef(audition);
  auditionRef.current = audition;
  const laneCardAudition: AuditionHandlers = {
    play: (request) => auditionRef.current?.play(request),
    pause: () => auditionRef.current?.pause(),
    stop: () => auditionRef.current?.stop(),
    setLoop: (on) => auditionRef.current?.setLoop(on),
  };
  // Cards on hover (#178 docs, #206 definitions, #213 lane cards): one toggle for all.
  const hoverPointer = () => [
    hoverDocsPointer(hoverHandlers),
    definitionCard(),
    laneCard({ sliders: laneCardSliders, audition: laneCardAudition }),
  ];
  const hoverDocsRef = useRef(hoverDocs);
  hoverDocsRef.current = hoverDocs;
  // The playlist section's menu and Add lane dialog (#221): React UI the editor extension opens.
  const [playlistMenu, setPlaylistMenu] = useState<{
    view: EditorView;
    request: PlaylistMenuRequest;
  } | null>(null);
  const [addLaneTarget, setAddLaneTarget] = useState<{
    view: EditorView;
    afterLane: string | null;
  } | null>(null);
  const playlistHandlers = useRef<PlaylistBarsHandlers>({
    openMenu: (v, request) => setPlaylistMenu({ view: v, request }),
    addLane: (v, afterLane) => setAddLaneTarget({ view: v, afterLane }),
  });
  const transportRef = useRef(transport);
  transportRef.current = transport;
  const onPlaylistMapRef = useRef(onPlaylistMap);
  onPlaylistMapRef.current = onPlaylistMap;
  const lastMapKey = useRef<string | null>(null);
  const reportPlaylistMap = (state: EditorState) => {
    const map = playlistMap(state.field(playlistField, false) ?? null);
    const key = mapKey(map);
    if (key === lastMapKey.current) return;
    lastMapKey.current = key;
    onPlaylistMapRef.current?.(map);
  };
  const onMutesRef = useRef(onMutesChange);
  onMutesRef.current = onMutesChange;
  const reportMutes = (state: EditorState) =>
    onMutesRef.current?.([...(state.field(mutedField, false) ?? [])]);
  const minimapCompartment = useRef(new Compartment());
  const minimapRef = useRef(minimap);
  minimapRef.current = minimap;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSelectionRef = useRef(onSelectionChange);
  onSelectionRef.current = onSelectionChange;
  /**
   * The state when an AI change began. Streaming edits the document without history, but CodeMirror
   * still maps history entries through those edits, which would erase the user's earlier undo steps.
   * So commit and cancel restore this exact state (document, selection and history) first.
   */
  const ai = useRef<{ state: EditorState } | null>(null);
  const editedSinceAi = useRef(false);
  const onSliderRef = useRef(onSlider);
  onSliderRef.current = onSlider;
  const onMarksRef = useRef(onMarksChange);
  onMarksRef.current = onMarksChange;
  const nextMarkId = useRef(1);
  /** Reports the marks in `state`. `setState` fires no update listeners, so callers of it use this too. */
  const reportMarks = (state: EditorState) =>
    onMarksRef.current?.(currentMarks(state).map((m) => m.id));
  /**
   * A slider drag in progress. Intermediate rewrites skip history; at the end the starting literal is put
   * back and the final value applied once, so a whole gesture is one undo step.
   */
  const sliderGesture = useRef<{ state: EditorState; sliderId: SliderId } | null>(null);

  useEffect(() => {
    if (!host.current) return;
    const rewrite = (
      v: EditorView,
      sliderId: SliderId,
      value: number | string,
      history: boolean,
    ) => {
      const placed = v.state.field(sliderField).find((s) => s.spec.sliderId === sliderId);
      if (!placed) return null;
      const text = typeof value === 'string' ? value : formatSliderValue(value, placed.spec);
      if (v.state.sliceDoc(placed.from, placed.to) !== text)
        v.dispatch({
          changes: { from: placed.from, to: placed.to, insert: text },
          annotations: [
            sliderEdit.of(sliderId),
            ...(history ? [] : [Transaction.addToHistory.of(false)]),
          ],
          userEvent: 'input.slider',
        });
      return Number(text);
    };
    const handlers: SliderHandlers = {
      drag(v, sliderId, value, phase) {
        if (ai.current || v.state.readOnly) return;
        if (phase === 'start') {
          sliderGesture.current = { state: v.state, sliderId };
          return;
        }
        const gesture = sliderGesture.current;
        if (!gesture || gesture.sliderId !== sliderId) return;
        if (phase === 'move') {
          const sent = rewrite(v, sliderId, value, false);
          if (sent !== null) onSliderRef.current?.(sliderId, sent);
          return;
        }
        sliderGesture.current = null;
        const placed = v.state.field(sliderField).find((s) => s.spec.sliderId === sliderId);
        const started = gesture.state.field(sliderField).find((s) => s.spec.sliderId === sliderId);
        if (!placed || !started) return;
        const final = v.state.sliceDoc(placed.from, placed.to);
        if (gesture.state.doc.eq(v.state.doc)) return;
        // One undo step per gesture: put the starting literal back outside history, then apply the final
        // one with history. Plain transactions, not setState, so the editor isn't rebuilt (#109).
        rewrite(v, sliderId, gesture.state.sliceDoc(started.from, started.to), false);
        rewrite(v, sliderId, final, true);
      },
    };
    sliderHandlers.current = handlers;
    extensions.current = [
      basicSetup,
      // Comment and name colours from design tokens (#197); replaces basicSetup's fallback style.
      streuselHighlighting(),
      markHeadings(),
      // MARK headings' sections fold from the gutter or Ctrl+Shift+[ / Cmd+Alt+[ (basicSetup's fold gutter and keymap).
      markSectionFolding(),
      stickyDefinition(),
      codeNavigation(),
      minimapCompartment.current.of(minimapRef.current ? minimapExtension() : []),
      findWidget(),
      sliderWidgets(handlers),
      playbackHighlights(),
      playlistScroll(),
      playlistBars(playlistHandlers.current),
      playlistSteps(),
      playlistMute(),
      laneStandard(),
      playlistTransport({ get: () => transportRef.current }),
      javascript(),
      hoverDocsBase(hoverHandlers),
      hoverCompartment.current.of(hoverDocsRef.current ? hoverPointer() : []),
      EditorView.lineWrapping,
      readOnly.current.of(EditorState.readOnly.of(false)),
      // Outside the hover compartment, so it keeps its value while hover cards are toggled.
      auditionViewField,
      EditorView.contentAttributes.of({ 'aria-label': label }),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) {
          if (!u.transactions.some((t) => t.annotation(fromApp))) editedSinceAi.current = true;
          onChangeRef.current(u.state.doc.toString());
        }
        if (u.selectionSet || u.docChanged) {
          onSelectionRef.current?.(u.state.selection.ranges.some((r) => !r.empty));
        }
        if (u.startState.field(marksField).marks !== u.state.field(marksField).marks)
          reportMarks(u.state);
        if (u.startState.field(playlistField, false) !== u.state.field(playlistField, false))
          reportPlaylistMap(u.state);
        if (u.startState.field(mutedField, false) !== u.state.field(mutedField, false))
          reportMutes(u.state);
      }),
      changeMarks(),
      EditorView.theme({
        '&': {
          height: '100%',
          fontSize: '13px',
          backgroundColor: 'var(--card)',
          color: 'var(--foreground)',
        },
        '.cm-scroller': { overflow: 'auto' },
        '.cm-content': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
        '.cm-gutters': {
          backgroundColor: 'var(--muted)',
          borderRight: '1px solid var(--border)',
        },
        // Barely lighter than the background (#181). Translucent on purpose: the selection layer is
        // drawn behind line backgrounds, so an opaque tint would hide selections on the active line.
        '.cm-activeLine': {
          backgroundColor: 'color-mix(in srgb, var(--foreground) 5%, transparent)',
        },
        '.cm-activeLineGutter': {
          backgroundColor: 'color-mix(in srgb, var(--foreground) 6%, var(--muted))',
        },
        '&.cm-focused': { outline: '2px solid var(--ring)', outlineOffset: '-2px' },
        // The caret follows the text colour, so it is light in the dark theme.
        '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--foreground)' },
      }),
    ];
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({ doc: value, extensions: extensions.current }),
    });
    view.current = v;
    reportPlaylistMap(v.state);
    return () => {
      v.destroy();
      view.current = null;
    };
    // Created once; later `value` changes are applied by the effects below.
  }, []);

  // A new document (Open, New): fresh state, so undo can't cross into the previous track.
  const lastReset = useRef(resetKey);
  useEffect(() => {
    const v = view.current;
    if (!v || resetKey === lastReset.current) return;
    lastReset.current = resetKey;
    ai.current = null;
    editedSinceAi.current = false;
    // The find query and options outlive the document while the app is open (#187, task brief E5).
    const query = getSearchQuery(v.state);
    v.setState(EditorState.create({ doc: value, extensions: extensions.current }));
    applyHoverDocs(v);
    applyMinimap(v);
    v.dispatch({ effects: setSearchQuery.of(query) });
    onSelectionRef.current?.(false);
    reportMarks(v.state);
    reportPlaylistMap(v.state);
    reportMutes(v.state);
  }, [resetKey, value]);

  // The transport moved, started or stopped outside the editor: redraw the playlist header (#173).
  const transportRevision = transport
    ? `${transport.revision}:${transport.moving}:${transport.looping}`
    : '';
  useEffect(() => {
    if (view.current) refreshTransport(view.current);
  }, [transportRevision]);

  // The hover docs toggle (#178 E7): removing the pointer extension also removes its open card.
  // Also re-applied after `setState`, which brings back the compartment's value from creation.
  const applyHoverDocs = (v: EditorView) =>
    v.dispatch({
      effects: hoverCompartment.current.reconfigure(hoverDocsRef.current ? hoverPointer() : []),
    });
  useEffect(() => {
    if (view.current) applyHoverDocs(view.current);
  }, [hoverDocs]);

  // The minimap (#197): removed at phone width, where the editor needs every column.
  const applyMinimap = (v: EditorView) =>
    v.dispatch({
      effects: minimapCompartment.current.reconfigure(minimapRef.current ? minimapExtension() : []),
    });
  useEffect(() => {
    if (view.current) applyMinimap(view.current);
  }, [minimap]);

  // New sliders from the player: show controls where the evaluated code's positions still hold.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    v.dispatch({
      effects: setSliders.of({
        code: sliders?.code ?? '',
        sliders: sliders?.sliders ?? [],
        ...(sliders?.toDoc ? { toDoc: sliders.toDoc } : {}),
      }),
    });
  }, [sliders]);

  // The player's audition state, for the lane card's buttons (#219). Effect-only, like highlights.
  const auditionState = audition?.state ?? null;
  const auditionError = audition?.error ?? null;
  const auditionLoop = audition?.loop ?? false;
  const auditionDisabled = audition?.disabled ?? null;
  useEffect(() => {
    view.current?.dispatch({
      effects: setAuditionView.of({
        state: auditionState && {
          key: auditionState.key,
          name: auditionState.name,
          mode: auditionState.mode,
        },
        error: auditionError,
        loop: auditionLoop,
        disabled: auditionDisabled,
      }),
    });
  }, [auditionState, auditionError, auditionLoop, auditionDisabled, resetKey]);

  // Playback highlights: effect-only transactions, so no history, no onChange and no selection change.
  useEffect(() => {
    if (!highlights) return;
    return highlights((next) => view.current?.dispatch({ effects: setHighlights.of(next) }));
  }, [highlights]);

  // Other outside changes to `value` (the stopgap AI panel): swap the document without history.
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value && !ai.current) {
      v.dispatch({
        changes: { from: 0, to: v.state.doc.length, insert: value },
        annotations: [fromApp.of(true), Transaction.addToHistory.of(false)],
      });
    }
  }, [value]);

  const replaceAll = (v: EditorView, code: string, history: boolean, userEvent?: string) =>
    v.dispatch({
      changes: { from: 0, to: v.state.doc.length, insert: code },
      annotations: [fromApp.of(true), ...(history ? [] : [Transaction.addToHistory.of(false)])],
      ...(userEvent ? { userEvent } : {}),
    });

  /** Puts back a saved state. `setState` fires no update listeners, so report the document here. */
  const restore = (v: EditorView, state: EditorState) => {
    v.setState(state);
    applyHoverDocs(v);
    onChangeRef.current(state.doc.toString());
    onSelectionRef.current?.(state.selection.ranges.some((r) => !r.empty));
    reportMarks(state);
  };

  const setReadOnly = (v: EditorView, on: boolean) =>
    v.dispatch({ effects: readOnly.current.reconfigure(EditorState.readOnly.of(on)) });

  useImperativeHandle(
    ref,
    () => ({
      insert(code) {
        const v = view.current;
        if (!v || ai.current) return;
        const { from, to } = v.state.selection.main;
        const change = insertion(v.state.doc.toString(), from, to, code);
        v.dispatch({
          changes: { from: change.from, to: change.to, insert: change.insert },
          selection: { anchor: change.cursor },
          scrollIntoView: true,
          userEvent: 'input.paste',
        });
        v.focus();
      },
      insertSound(sound) {
        const v = view.current;
        if (!v || ai.current) return null;
        const { from, to } = v.state.selection.main;
        const change = soundInsertion(v.state, from, to, sound);
        v.dispatch({
          changes: { from: change.from, to: change.to, insert: change.insert },
          selection: { anchor: change.cursor },
          scrollIntoView: true,
          userEvent: 'input.paste',
        });
        v.focus();
        return change.insert.trim();
      },
      getSelection() {
        const v = view.current;
        if (!v) return '';
        return v.state.selection.ranges
          .filter((r) => !r.empty)
          .map((r) => v.state.sliceDoc(r.from, r.to))
          .join('\n');
      },
      focus() {
        view.current?.focus();
      },
      beginAi() {
        const v = view.current;
        if (!v || ai.current) return;
        ai.current = { state: v.state };
        setReadOnly(v, true);
      },
      streamAi(code) {
        const v = view.current;
        if (!v || !ai.current || v.state.doc.toString() === code) return;
        replaceAll(v, code, false);
      },
      commitAi(code, changes) {
        const v = view.current;
        const started = ai.current;
        if (!v || !started) return [];
        // Back to the exact starting state, then one recorded change: a single undo step that
        // leaves the user's earlier history intact.
        ai.current = null;
        if (changes && v.state.doc.eq(started.state.doc)) {
          // Nothing was streamed into the document, so there is nothing to restore. The change marks
          // (#180) arrive in the same transaction, already in the new document's positions.
          setReadOnly(v, false);
          const marks = marksFor(changes, nextMarkId.current);
          nextMarkId.current += marks.length;
          v.dispatch({
            changes: [...changes],
            effects: [setMarks.of(marks), flashMarks.of('all')],
            annotations: fromApp.of(true),
            userEvent: 'ai.edit',
          });
          editedSinceAi.current = false;
          setTimeout(() => {
            if (view.current?.state.field(marksField).flash === 'all')
              view.current.dispatch({ effects: flashMarks.of(null) });
          }, PULSE_MS);
          const doc = v.state.doc;
          return marks.map((m) => ({
            id: m.id,
            fromLine: doc.lineAt(m.from).number,
            toLine: doc.lineAt(m.to).number,
            removed: m.from === m.to,
          }));
        }
        // A whole new file gets no marks; replacing the document clears any earlier ones.
        restore(v, started.state);
        if (code !== started.state.doc.toString()) replaceAll(v, code, true, 'ai.edit');
        editedSinceAi.current = false;
        return [];
      },
      cancelAi() {
        const v = view.current;
        const started = ai.current;
        if (!v || !started) return;
        ai.current = null;
        if (v.state.doc.eq(started.state.doc)) setReadOnly(v, false);
        else restore(v, started.state);
      },
      editedSinceLastAi: () => editedSinceAi.current,
      replace(code) {
        const v = view.current;
        if (!v || ai.current || v.state.doc.toString() === code) return;
        replaceAll(v, code, true, 'ai.revert');
      },
      goToMark(id) {
        const v = view.current;
        return v ? goToMark(v, id) : false;
      },
      clearMarks() {
        if (view.current) clearMarks(view.current);
      },
    }),
    [],
  );

  return (
    <>
      <div
        ref={host}
        data-testid="code-editor"
        className={
          className ?? 'max-h-[60vh] min-h-48 overflow-auto rounded-md border border-border'
        }
      />
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <PlaylistMenu
        menu={playlistMenu}
        onClose={() => setPlaylistMenu(null)}
        onAddLane={(v, afterLane) => {
          setPlaylistMenu(null);
          setAddLaneTarget({ view: v, afterLane });
        }}
      />
      <AddLaneDialog target={addLaneTarget} onClose={() => setAddLaneTarget(null)} />
    </>
  );
}
