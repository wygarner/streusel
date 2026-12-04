import {
  StateEffect,
  StateField,
  type ChangeDesc,
  type EditorState,
  type Extension,
  type Transaction,
} from '@codemirror/state';
import {
  EditorView,
  ViewPlugin,
  keymap,
  showTooltip,
  type PluginValue,
  type Tooltip,
  type TooltipView,
  type ViewUpdate,
} from '@codemirror/view';
import { auditionCode, type Audition } from './audition';
import { variableAt } from './code-scopes';
import { goToFooter } from './definition-card';
import { HOVER_DOCS_DELAY_MS } from './hover-docs';
import { BoundEditor, laneCardEdit } from './lane-card-editor';
import {
  laneAt,
  laneClips,
  laneEntry,
  referencedDefinitions,
  statementAt,
  stepAt,
  type Clip,
  type Range,
  type Step,
} from './lane-targets';
import type { SliderHandlers } from './slider-widgets';

/**
 * The lane card (#213, spec §9): resting on a step letter in a playlist row, or on a lane name whose
 * clips can be listed (#219, §10), lists the lane's clips. From there the user drills into a clip's
 * definition, the instruments it uses, theirs, and back. Each definition is editable in place (§10).
 *
 * One tooltip, opened and closed here rather than by `hoverTooltip`, so it can stay open while it
 * has focus and be used from the keyboard. Reads the syntax tree only; text only, never HTML. Edits
 * made in the card are a draft until Save writes them through `BoundEditor`; nothing is evaluated.
 */

/** How long the pointer may be away from both the letter and the card before it closes. */
export const LANE_CARD_LEAVE_MS = 300;
const FIRST_LINE_CHARS = 40;

const openCard = StateEffect.define<Step>();
const closeCard = StateEffect.define<null>();

/** An open card: what it is for, and whether an edit has since removed that clip or lane. */
export interface OpenCard {
  step: Step;
  /** The step (or lane) no longer resolves after an edit made from the card (§10). */
  gone: boolean;
  /** The same function for the card's lifetime, so CodeMirror keeps the card (and its editor) on update. */
  create: (view: EditorView) => TooltipView;
}

/** Edits the card survives: its own, and undo/redo (which the card's code runs on the main view). */
const survives = (tr: Transaction) =>
  !!tr.annotation(laneCardEdit) || tr.isUserEvent('undo') || tr.isUserEvent('redo');

/** The card's step after `changes`: found again, or kept in place and marked gone. */
function follow(state: EditorState, open: OpenCard, changes: ChangeDesc): OpenCard {
  const { step } = open;
  const from = changes.mapPos(step.from, 1);
  const next = step.onLane ? laneAt(state, from, 1) : stepAt(state, from, 1);
  if (next && next.lane === step.lane && next.word === step.word)
    return { ...open, step: next, gone: false };
  const to = Math.max(from, changes.mapPos(step.to, -1));
  return { ...open, step: { ...step, from, to }, gone: true };
}

/** The card that is open, or null. Edits close it, except the card's own (spec §10). */
export const laneCardField = StateField.define<OpenCard | null>({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) {
      if (e.is(openCard)) return { step: e.value, gone: false, create: (v) => new LaneCard(v) };
      if (e.is(closeCard)) return null;
    }
    if (!value || !tr.docChanged) return value;
    return survives(tr) ? follow(tr.state, value, tr.changes) : null;
  },
  provide: (f) =>
    showTooltip.from(f, (open): Tooltip | null =>
      open ? { pos: open.step.from, end: open.step.to, above: false, create: open.create } : null,
    ),
});

/** The step letter, or a lane name whose clips can be listed, at `pos`. */
const cardTarget = (state: EditorState, pos: number) => stepAt(state, pos) ?? laneAt(state, pos);

/** Opens the card for the step letter or lane name at `pos`. Returns false when there is none. */
export function openLaneCard(view: EditorView, pos: number): boolean {
  const step = cardTarget(view.state, pos);
  if (!step) return false;
  view.dispatch({ effects: openCard.of(step) });
  return true;
}

export function closeLaneCard(view: EditorView): boolean {
  if (!view.state.field(laneCardField, false)) return false;
  const hadFocus = cardDom(view)?.contains(document.activeElement) ?? false;
  view.dispatch({ effects: closeCard.of(null) });
  if (hadFocus) view.focus();
  return true;
}

const cardDom = (view: EditorView) => view.dom.querySelector<HTMLElement>('.cm-laneCard');

/** Main views whose open card has unsaved changes: it then stays open until saved or discarded. */
const dirtyCards = new WeakSet<EditorView>();
export const laneCardDirty = (view: EditorView) => dirtyCards.has(view);
const DRAFT_LOCK = 'Save or discard your changes first';

type Level =
  | { kind: 'lane' }
  | {
      kind: 'def';
      name: string;
      target: Range;
      /** The definition was deleted while the card showed it (§10). */
      gone?: true;
      /** Set on a clip's own level (opened from the lane list): its key, for Play (§10). */
      clipKey?: string;
    };

/** The slider handlers lane card editors use: the main editor's, set by `laneCard()`. */
const sliderHandlers = new WeakMap<EditorView, SliderHandlers>();
const noSliders: SliderHandlers = { drag: () => {} };

// ── Auditions (#219, spec §10) ──────────────────────────────────────────────────────────────────────

/** What the card shows of auditions: set by the editor from Create's player state. */
export interface AuditionView {
  /** The clip auditioning now, by the card's key for it (`lane:key`). */
  state: { key: string; name: string; mode: 'starting' | 'playing' | 'paused' } | null;
  /** The last audition's error, shown as text in the card. */
  error: { key: string; message: string } | null;
  loop: boolean;
  /** Why Play is disabled (as Create's Play), or null. */
  disabled: string | null;
}
/** What the card can ask of Create's player. */
export interface AuditionHandlers {
  play(request: { key: string; name: string; doc: string } & Audition): void;
  pause(): void;
  stop(): void;
  setLoop(on: boolean): void;
}
const IDLE: AuditionView = { state: null, error: null, loop: false, disabled: null };
export const setAuditionView = StateEffect.define<AuditionView>();
export const auditionViewField = StateField.define<AuditionView>({
  create: () => IDLE,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setAuditionView)) value = e.value;
    return value;
  },
});
const auditionHandlers = new WeakMap<EditorView, AuditionHandlers>();
/** The card's key for a lane's clip: auditions are told apart by it. */
const auditionKey = (lane: string, clipKey: string) => `${lane}:${clipKey}`;
const UNPLAYABLE = 'Can’t play this clip on its own';

/** The card's DOM and its drill-down path. Lives as long as the tooltip. */
class LaneCard implements TooltipView {
  dom: HTMLElement;
  private path: Level[];
  private editor: BoundEditor | null = null;
  private refresh: number | null = null;
  private initial: Step;

  constructor(private view: EditorView) {
    const step = view.state.field(laneCardField)!.step;
    this.initial = step;
    this.dom = document.createElement('div');
    this.dom.className = 'cm-laneCard';
    this.dom.tabIndex = -1;
    this.dom.dataset.testid = 'lane-card';
    this.dom.setAttribute('role', 'dialog');
    this.dom.setAttribute('aria-label', `Clips in lane ${step.lane}`);
    // Clips that can't be listed: start at the clips variable's own definition.
    this.path = step.clips
      ? [{ kind: 'lane' }]
      : [{ kind: 'def', name: step.lane, target: clipsTarget(view.state, step) }];
    // Keep the editor's own mouse handling (selection, Cmd/Ctrl+click) out of the card.
    this.dom.addEventListener('mousedown', (e) => e.stopPropagation());
    this.dom.addEventListener('keydown', (e) => this.onKey(e));
    this.dom.addEventListener('focusout', (e) => {
      const next = e.relatedTarget as Node | null;
      if (next && (this.dom.contains(next) || this.view.dom.contains(next))) return;
      // Focus left for somewhere else on the page. Unsaved changes keep the card open.
      if (next && !this.dirty) closeLaneCard(this.view);
    });
    this.render(false);
  }

  private get level(): Level {
    return this.path[this.path.length - 1]!;
  }

  /** The step the card is for, as of the latest edit. */
  private get step(): Step {
    return this.view.state.field(laneCardField, false)?.step ?? this.initial;
  }

  private get gone(): boolean {
    return this.view.state.field(laneCardField, false)?.gone ?? false;
  }

  /** Every main-view update: follow edits, and keep the card's editor in line with the document. */
  update(u: ViewUpdate) {
    if (u.startState.field(auditionViewField, false) !== u.state.field(auditionViewField, false))
      this.syncControls();
    if (!u.docChanged) {
      this.editor?.mainUpdate(u);
      return;
    }
    for (const level of this.path)
      if (level.kind === 'def') {
        const from = u.changes.mapPos(level.target.from, 1);
        level.target = { from, to: Math.max(from, u.changes.mapPos(level.target.to, -1)) };
      }
    this.editor?.mainUpdate(u);
    this.refreshSoon();
  }

  /** After edits: redraw everything but the editor, once per frame. */
  private refreshSoon() {
    if (this.refresh !== null) return;
    this.refresh = requestAnimationFrame(() => {
      this.refresh = null;
      if (this.editor) this.refreshAround();
      else this.render(false);
    });
  }

  /** Redraws the header, notices and "Uses" list around the editor, which keeps its focus and cursor. */
  private refreshAround() {
    const level = this.level;
    if (level.kind !== 'def') return;
    this.dom.querySelector('.cm-laneCard-header')?.replaceWith(this.header());
    this.dom.querySelector('.cm-laneCard-notice')?.remove();
    const notice = this.notice();
    if (notice) this.dom.querySelector('.cm-laneCard-body')?.prepend(notice);
    this.dom.querySelector('.cm-laneCard-uses')?.replaceWith(this.nameList(this.view.state, level));
    this.syncControls();
    this.syncDraft();
  }

  /** Save and Discard under the code, with a note while there are unsaved changes. */
  private draftBar(): HTMLElement {
    const bar = document.createElement('div');
    bar.className = 'cm-laneCard-actions';
    const status = bar.appendChild(document.createElement('span'));
    status.className = 'cm-laneCard-draft';
    status.setAttribute('role', 'status');
    const discard = bar.appendChild(this.button('Discard', () => this.discardAndClose()));
    discard.className = 'cm-laneCard-discard';
    discard.title = 'Discard changes and close (Esc)';
    const save = bar.appendChild(this.button('Save', () => this.save()));
    save.className = 'cm-laneCard-save';
    save.title = 'Save to the file (Cmd/Ctrl+S)';
    return bar;
  }

  private get audition(): AuditionView {
    return this.view.state.field(auditionViewField, false) ?? IDLE;
  }

  /** The lane's clips as the document has them now. */
  private currentClips(): Clip[] | null {
    return this.gone ? this.listAgain(this.view.state) : this.step.clips;
  }

  /** Play or Pause for clip `clipKey` (§10). Its code is built at the moment of pressing. */
  private togglePlay(clipKey: string) {
    const handlers = auditionHandlers.get(this.view);
    const { state: playing, disabled } = this.audition;
    if (!handlers || disabled) return;
    const key = auditionKey(this.step.lane, clipKey);
    if (playing?.key === key && playing.mode !== 'paused') {
      if (playing.mode === 'playing') handlers.pause();
      return;
    }
    // An unsaved draft is what plays: the file with the card's code in it.
    const state = this.editor?.draftState() ?? this.view.state;
    const entry = laneEntry(state, this.step.lane);
    const clips =
      state === this.view.state ? this.currentClips() : entry && laneClips(state, entry);
    const clip = clips?.find((c) => c.key === clipKey);
    const built = clip && auditionCode(state, clip);
    if (!clip || !built) return;
    handlers.play({
      key,
      name: clip.name ?? clip.key,
      doc: state.doc.toString(),
      ...built,
    });
  }

  /** A Play/Pause button for a clip, kept in step with the player by `syncControls`. */
  private playButton(clip: Clip): HTMLButtonElement {
    const b = this.button('', () => this.togglePlay(clip.key));
    b.className = 'cm-laneCard-play';
    b.dataset.auditionKey = auditionKey(this.step.lane, clip.key);
    b.dataset.clipName = clip.name ?? clip.key;
    if (!auditionCode(this.view.state, clip)) b.dataset.unplayable = '';
    return b;
  }

  /** The buttons and error as the player has them now, updated in place so focus stays put. */
  private syncControls() {
    const { state: playing, error, loop, disabled } = this.audition;
    for (const b of this.dom.querySelectorAll<HTMLButtonElement>('.cm-laneCard-play')) {
      const mine = playing?.key === b.dataset.auditionKey;
      const pause = mine && playing!.mode !== 'paused';
      const label = `${pause ? 'Pause' : 'Play'} ${b.dataset.clipName}`;
      b.textContent = pause ? '❚❚' : '▶';
      b.setAttribute('aria-label', label);
      const unplayable = b.dataset.unplayable !== undefined;
      // Not disabled while it starts: disabling the focused button would drop focus (togglePlay
      // ignores the click instead).
      b.disabled = !!disabled || unplayable;
      b.setAttribute('aria-busy', String(mine && playing!.mode === 'starting'));
      b.title = disabled ?? (unplayable ? UNPLAYABLE : label);
    }
    const toggle = this.dom.querySelector<HTMLButtonElement>('.cm-laneCard-loop');
    toggle?.setAttribute('aria-pressed', String(loop));
    this.dom.querySelector('.cm-laneCard-error')?.remove();
    if (error?.key.startsWith(`${this.step.lane}:`)) {
      const box = document.createElement('div');
      box.className = 'cm-laneCard-error';
      box.setAttribute('role', 'alert');
      box.textContent = error.message;
      this.dom.querySelector('.cm-laneCard-body')?.prepend(box);
    }
  }

  /** "This clip is no longer in the lane" while an edit has removed it (§10). */
  private notice(): HTMLElement | null {
    if (!this.gone) return null;
    const notice = document.createElement('div');
    notice.className = 'cm-laneCard-notice';
    notice.setAttribute('role', 'status');
    notice.textContent = this.step.onLane
      ? 'This lane is no longer in the lanes table.'
      : 'This clip is no longer in the lane.';
    return notice;
  }

  /** Whether the card's code has changes not yet saved to the file. */
  private get dirty(): boolean {
    return this.editor?.dirty ?? false;
  }

  /** Save and Discard follow the draft; leaving the level waits for one of them. */
  private syncDraft() {
    const dirty = this.dirty;
    if (dirty) dirtyCards.add(this.view);
    else dirtyCards.delete(this.view);
    const readOnly = this.view.state.readOnly;
    const save = this.dom.querySelector<HTMLButtonElement>('.cm-laneCard-save');
    const discard = this.dom.querySelector<HTMLButtonElement>('.cm-laneCard-discard');
    if (save) save.disabled = !dirty || readOnly;
    if (discard) discard.disabled = !dirty;
    const status = this.dom.querySelector<HTMLElement>('.cm-laneCard-draft');
    if (status) status.textContent = dirty ? 'Unsaved changes' : '';
    for (const el of this.dom.querySelectorAll<HTMLElement>(
      '.cm-laneCard-back, .cm-laneCard-crumbs button, .cm-laneCard-uses .cm-laneCard-row',
    )) {
      if (dirty && !el.hasAttribute('aria-disabled')) {
        el.setAttribute('aria-disabled', 'true');
        el.dataset.draftLock = '';
        el.dataset.title = el.title;
        el.title = DRAFT_LOCK;
      } else if (!dirty && el.dataset.draftLock !== undefined) {
        el.removeAttribute('aria-disabled');
        delete el.dataset.draftLock;
        el.title = el.dataset.title ?? '';
        delete el.dataset.title;
      }
    }
    for (const go of this.dom.querySelectorAll<HTMLButtonElement>('.cm-definitionCard-go')) {
      go.disabled = dirty;
      go.title = dirty ? DRAFT_LOCK : '';
    }
  }

  /** Writes the draft into the file (§10, 2026-12-03): one undo step, the editor stays where it is. */
  private save() {
    if (!this.editor?.save()) return;
    this.syncDraft();
  }

  /** Drops the draft and closes the card. */
  private discardAndClose() {
    this.editor?.discard();
    dirtyCards.delete(this.view);
    closeLaneCard(this.view);
  }

  destroy() {
    dirtyCards.delete(this.view);
    if (this.refresh !== null) cancelAnimationFrame(this.refresh);
    this.editor?.destroy();
    this.editor = null;
    // Closing the card stops its audition (spec §10).
    if (this.audition.state) auditionHandlers.get(this.view)?.stop();
  }

  private onKey(e: KeyboardEvent) {
    // Keys typed in the card's code belong to the code (Backspace edits, ↑/↓ move the cursor). Escape
    // is the code editor's own (it closes the card).
    if (e.defaultPrevented || this.editor?.view.dom.contains(e.target as Node)) return;
    const rows = [...this.dom.querySelectorAll<HTMLElement>('[data-row]:not([aria-disabled])')];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    let handled = true;
    if (e.key === 'Escape') this.discardAndClose();
    else if (e.key === 'ArrowDown') rows[Math.min(at + 1, rows.length - 1)]?.focus();
    else if (e.key === 'ArrowUp') rows[Math.max(at - 1, 0)]?.focus();
    else if (e.key === 'Backspace' || (e.key === 'ArrowLeft' && e.altKey)) this.back();
    else handled = false;
    if (handled) {
      e.preventDefault();
      // The editor's keymaps (Go Back on Alt+←) must not see keys meant for the card.
      e.stopPropagation();
    }
  }

  private open(level: Level) {
    if (this.dirty) return;
    this.path.push(level);
    this.render(true);
  }

  private back() {
    if (this.dirty) return;
    if (this.path.length > 1) this.path.pop();
    this.render(true);
  }

  private toDepth(depth: number) {
    if (this.dirty) return;
    this.path.length = depth + 1;
    this.render(true);
  }

  /** Redraws the current level. With `focus`, keyboard focus moves to its first row. */
  private render(focus: boolean) {
    const { state } = this.view;
    this.editor?.destroy();
    this.editor = null;
    this.dom.textContent = '';
    this.dom.append(this.header());
    const body = this.dom.appendChild(document.createElement('div'));
    body.className = 'cm-laneCard-body';
    const notice = this.notice();
    if (notice) body.append(notice);
    const level = this.level;
    if (level.kind === 'lane') {
      const clips = this.gone ? this.listAgain(state) : this.step.clips;
      if (clips) body.append(this.clipList(state, clips));
    } else {
      body.append(this.code(level));
      if (this.editor) body.append(this.draftBar());
      body.append(this.nameList(state, level));
      this.dom.append(
        goToFooter(this.view, level.target, this.step.from, () => closeLaneCard(this.view)),
      );
    }
    this.syncControls();
    this.syncDraft();
    if (focus) {
      const first = this.dom.querySelector<HTMLElement>(
        '[data-row]:not([aria-disabled]), .cm-definitionCard-go',
      );
      (first ?? this.dom).focus({ preventScroll: true });
    }
  }

  private header(): HTMLElement {
    const header = document.createElement('div');
    header.className = 'cm-laneCard-header';
    if (this.path.length > 1) {
      const back = header.appendChild(this.button('‹ Back', () => this.back()));
      back.className = 'cm-laneCard-back';
    }
    const crumbs = header.appendChild(document.createElement('nav'));
    crumbs.className = 'cm-laneCard-crumbs';
    crumbs.setAttribute('aria-label', 'Path');
    this.path.forEach((level, i) => {
      if (i > 0) crumbs.append(' › ');
      const label = level.kind === 'lane' ? this.step.lane : level.name;
      if (i === this.path.length - 1) {
        const here = crumbs.appendChild(document.createElement('span'));
        here.className = 'cm-laneCard-crumb-current';
        here.setAttribute('aria-current', 'location');
        here.textContent = label;
      } else crumbs.append(this.button(label, () => this.toDepth(i)));
    });
    // Play at every level (2026-12-04): the clip this path started from, so an instrument is heard in
    // its clip. At the lane list: the hovered letter's clip, else the lane's first.
    const clip = this.headerClip();
    if (clip) {
      const play = header.appendChild(this.playButton(clip));
      play.classList.add('cm-laneCard-headerPlay');
    }
    const loop = header.appendChild(
      this.button('Loop', () => {
        const handlers = auditionHandlers.get(this.view);
        handlers?.setLoop(!this.audition.loop);
      }),
    );
    loop.className = 'cm-laneCard-loop';
    loop.title = 'Loop the clip when it plays';
    loop.setAttribute('aria-pressed', String(this.audition.loop));
    return header;
  }

  /** The clip the header's Play auditions, or null when the lane's clips can't be listed. */
  private headerClip(): Clip | null {
    const clips = this.currentClips();
    if (!clips?.length) return null;
    const root = this.path[1];
    const key =
      root?.kind === 'def' && root.clipKey !== undefined
        ? root.clipKey
        : this.step.onLane
          ? undefined
          : this.step.word;
    return clips.find((c) => c.key === key) ?? (this.path.length === 1 ? clips[0]! : null);
  }

  /** The lane's clips listed again, when the card's own clip is gone but the lane may not be. */
  private listAgain(state: EditorState): Clip[] | null {
    const entry = laneEntry(state, this.step.lane);
    return entry && laneClips(state, entry);
  }

  /** The definition's code, editable in place (§10), or a note that it has been deleted. */
  private code(level: Extract<Level, { kind: 'def' }>): HTMLElement {
    const { state } = this.view;
    const statement = statementAt(state, level.target);
    const range = statement
      ? { from: statement.from, to: statement.to }
      : { from: level.target.from, to: level.target.to };
    if (level.gone || range.to <= range.from) {
      const gone = document.createElement('div');
      gone.className = 'cm-laneCard-notice';
      gone.setAttribute('role', 'status');
      gone.textContent = 'This definition is gone.';
      return gone;
    }
    this.editor = new BoundEditor(this.view, range, {
      onEscape: () => this.discardAndClose(),
      onSave: () => this.save(),
      onEdit: () => {
        this.syncDraft();
        this.refreshSoon();
      },
      onGone: () => {
        level.gone = true;
        this.render(false);
      },
      sliders: sliderHandlers.get(this.view) ?? noSliders,
    });
    const wrap = document.createElement('div');
    wrap.className = 'cm-laneCard-code';
    wrap.append(this.editor.view.dom);
    return wrap;
  }

  private clipList(state: EditorState, clips: Clip[]): HTMLElement {
    const list = document.createElement('div');
    list.className = 'cm-laneCard-list';
    list.setAttribute('role', 'list');
    for (const clip of clips) {
      const label = clip.name ?? firstLine(state, clip.value);
      const row = this.row(
        () =>
          this.open({
            kind: 'def',
            name: clip.name ?? clip.key,
            target: clip.target,
            clipKey: clip.key,
          }),
        clip.target,
      );
      if (!this.step.onLane && clip.key === this.step.word) {
        row.classList.add('cm-laneCard-current');
        row.setAttribute('aria-current', 'true');
      }
      const key = row.appendChild(document.createElement('span'));
      key.className = 'cm-laneCard-key';
      key.textContent = clip.key;
      const name = row.appendChild(document.createElement('span'));
      name.className = clip.name ? 'cm-laneCard-name' : 'cm-laneCard-inline';
      name.textContent = label;
      row.append(lineNo(state, clip.target));
      // The row and its Play button are one list item (a button can't hold another).
      row.removeAttribute('role');
      const item = list.appendChild(document.createElement('div'));
      item.className = 'cm-laneCard-item';
      item.setAttribute('role', 'listitem');
      item.append(row, this.playButton(clip));
    }
    return list;
  }

  private nameList(state: EditorState, level: Extract<Level, { kind: 'def' }>): HTMLElement {
    const names = level.gone ? [] : referencedDefinitions(state, level.target);
    const section = document.createElement('div');
    section.className = 'cm-laneCard-uses';
    const title = section.appendChild(document.createElement('div'));
    title.className = 'cm-laneCard-usesTitle';
    title.textContent = names.length ? 'Uses' : 'Uses no other definitions';
    const list = section.appendChild(document.createElement('div'));
    list.setAttribute('role', 'list');
    const onPath = new Set(this.path.flatMap((l) => (l.kind === 'def' ? [l.target.from] : [])));
    for (const n of names) {
      const row = this.row(
        () => this.open({ kind: 'def', name: n.name, target: n.target }),
        n.target,
        onPath.has(n.target.from),
      );
      const name = row.appendChild(document.createElement('span'));
      name.className = 'cm-laneCard-name';
      name.textContent = n.name;
      row.append(lineNo(state, n.target));
      list.append(row);
    }
    return section;
  }

  private row(onOpen: () => void, target: Range, disabled = false): HTMLElement {
    const row = this.button('', onOpen);
    row.className = 'cm-laneCard-row';
    row.dataset.row = '';
    row.setAttribute('role', 'listitem');
    row.dataset.from = String(target.from);
    if (disabled) {
      // Already on the path: shown, but following it again would only go round in a circle.
      row.setAttribute('aria-disabled', 'true');
      row.title = 'Already open above';
    }
    return row;
  }

  private button(text: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (b.getAttribute('aria-disabled') === 'true') return;
      onClick();
    });
    return b;
  }
}

/** Where the clips variable is defined, for a lane whose clips can't be listed. */
function clipsTarget(state: EditorState, step: Step): Range {
  const def = variableAt(state, step.entry.clips.from, 1)?.def;
  return def
    ? { from: def.from, to: def.to }
    : { from: step.entry.key.from, to: step.entry.key.to };
}

function firstLine(state: EditorState, value: Range): string {
  const end = Math.min(value.to, state.doc.lineAt(value.from).to);
  const text = state.sliceDoc(value.from, end).trim();
  return text.length > FIRST_LINE_CHARS ? `${text.slice(0, FIRST_LINE_CHARS - 1)}…` : text;
}

function lineNo(state: EditorState, target: Range): HTMLElement {
  const no = document.createElement('span');
  no.className = 'cm-laneCard-line';
  no.textContent = `line ${state.doc.lineAt(target.from).number}`;
  return no;
}

// ── Pointer ───────────────────────────────────────────────────────────────────────────────────────

/** Opens the card after a rest on a step letter; closes it when the pointer has left both. */
class LaneHover implements PluginValue {
  private openTimer: ReturnType<typeof setTimeout> | null = null;
  private openFor: Range | null = null;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  private onMove = (e: MouseEvent) => this.move(e);
  private onLeave = () => {
    this.cancelOpen();
    this.scheduleClose();
  };
  private onPointerDown = (e: Event) => {
    const card = cardDom(this.view);
    if (card && !card.contains(e.target as Node) && !laneCardDirty(this.view))
      closeLaneCard(this.view);
  };
  private onScroll = () => {
    if (this.view.state.field(laneCardField, false) && !laneCardDirty(this.view))
      closeLaneCard(this.view);
  };

  constructor(private view: EditorView) {
    view.dom.addEventListener('mousemove', this.onMove);
    view.dom.addEventListener('mouseleave', this.onLeave);
    view.scrollDOM.addEventListener('scroll', this.onScroll, { passive: true });
    document.addEventListener('pointerdown', this.onPointerDown, true);
  }

  private move(e: MouseEvent) {
    const open = this.view.state.field(laneCardField, false);
    const card = cardDom(this.view);
    if (card?.contains(e.target as Node)) {
      this.cancelOpen();
      this.cancelClose();
      return;
    }
    const step = this.stepUnder(e);
    if (step && open && step.from === open.step.from) {
      this.cancelOpen();
      this.cancelClose();
      return;
    }
    if (open) this.scheduleClose();
    // A card with unsaved changes isn't replaced by hovering another step.
    if (!step || laneCardDirty(this.view)) return this.cancelOpen();
    if (this.openFor?.from === step.from) return;
    this.cancelOpen();
    this.openFor = step;
    this.openTimer = setTimeout(() => {
      this.openTimer = null;
      this.openFor = null;
      // A card being used from the keyboard stays put.
      if (cardDom(this.view)?.contains(document.activeElement)) return;
      this.cancelClose();
      this.view.dispatch({ effects: openCard.of(step) });
    }, HOVER_DOCS_DELAY_MS);
  }

  /** The step letter or lane name the pointer is actually over (not just nearest to). */
  private stepUnder(e: MouseEvent): Step | null {
    const pos = this.view.posAtCoords({ x: e.clientX, y: e.clientY });
    if (pos === null) return null;
    const step = cardTarget(this.view.state, pos);
    if (!step) return null;
    const start = this.view.coordsAtPos(step.from, 1);
    const end = this.view.coordsAtPos(step.to, -1);
    if (!start || !end) return null;
    const inside =
      e.clientX >= start.left &&
      e.clientX <= end.right &&
      e.clientY >= Math.min(start.top, end.top) &&
      e.clientY <= Math.max(start.bottom, end.bottom);
    return inside ? step : null;
  }

  private cancelOpen() {
    if (this.openTimer) clearTimeout(this.openTimer);
    this.openTimer = null;
    this.openFor = null;
  }

  private cancelClose() {
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.closeTimer = null;
  }

  private scheduleClose() {
    if (this.closeTimer || !this.view.state.field(laneCardField, false)) return;
    this.closeTimer = setTimeout(() => {
      this.closeTimer = null;
      // While the card has keyboard focus or unsaved changes it stays open (spec §9, §10).
      if (cardDom(this.view)?.contains(document.activeElement) || laneCardDirty(this.view)) return;
      closeLaneCard(this.view);
    }, LANE_CARD_LEAVE_MS);
  }

  destroy() {
    this.cancelOpen();
    this.cancelClose();
    this.view.dom.removeEventListener('mousemove', this.onMove);
    this.view.dom.removeEventListener('mouseleave', this.onLeave);
    this.view.scrollDOM.removeEventListener('scroll', this.onScroll);
    document.removeEventListener('pointerdown', this.onPointerDown, true);
  }
}

// ── Extension ─────────────────────────────────────────────────────────────────────────────────────

/**
 * The lane card. Lives in the hover-docs compartment, so the Hover docs toggle covers it. `sliders` are
 * the main editor's slider handlers, used by the card's code editor; `audition` plays clips alone (§10).
 */
export function laneCard(
  options: { sliders?: SliderHandlers; audition?: AuditionHandlers } = {},
): Extension {
  return [
    laneCardField,
    auditionViewField,
    ViewPlugin.define((view) => {
      if (options.sliders) sliderHandlers.set(view, options.sliders);
      if (options.audition) auditionHandlers.set(view, options.audition);
      return new LaneHover(view);
    }),
    keymap.of([{ key: 'Escape', run: closeLaneCard }]),
    EditorView.theme({
      // The card is the tooltip element itself (showTooltip adds `cm-tooltip` to it): this outranks
      // CodeMirror's light/dark tooltip theme.
      '.cm-tooltip.cm-laneCard': {
        color: 'var(--foreground)',
        border: '1px solid var(--border)',
        backgroundColor: 'var(--card)',
        borderRadius: '6px',
        boxShadow: '0 4px 16px rgb(0 0 0 / 0.25)',
      },
      '.cm-laneCard': {
        display: 'flex',
        flexDirection: 'column',
        maxWidth: '640px',
        minWidth: '260px',
        maxHeight: 'min(60vh, 420px)',
        fontSize: '12px',
        fontFamily: 'system-ui, sans-serif',
        outline: 'none',
      },
      '.cm-laneCard button': {
        font: 'inherit',
        color: 'inherit',
        background: 'none',
        border: 'none',
        padding: '0',
        cursor: 'pointer',
      },
      '.cm-laneCard button:focus-visible': {
        outline: '2px solid var(--ring)',
        outlineOffset: '-2px',
      },
      '.cm-laneCard-header': {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '4px 10px',
        borderBottom: '1px solid var(--border)',
        color: 'var(--muted-foreground)',
      },
      '.cm-laneCard-back': { padding: '1px 6px !important', borderRadius: '4px' },
      '.cm-laneCard-back:hover, .cm-laneCard-crumbs button:hover': { color: 'var(--foreground)' },
      '.cm-laneCard-crumbs button': { textDecoration: 'underline' },
      '.cm-laneCard-crumb-current': { color: 'var(--foreground)', fontWeight: '600' },
      '.cm-laneCard-body': { overflow: 'auto', minHeight: '0' },
      '.cm-laneCard-list, .cm-laneCard-uses': { padding: '4px 0' },
      '.cm-laneCard-usesTitle': {
        padding: '2px 10px',
        color: 'var(--muted-foreground)',
        borderTop: '1px solid var(--border)',
      },
      '.cm-laneCard-row': {
        display: 'flex !important',
        width: '100%',
        alignItems: 'baseline',
        gap: '10px',
        padding: '3px 10px !important',
        textAlign: 'left',
      },
      '.cm-laneCard-row:hover': { backgroundColor: 'var(--muted) !important' },
      '.cm-laneCard-row[aria-disabled]': { opacity: '0.5', cursor: 'default !important' },
      '.cm-laneCard-current': {
        backgroundColor: 'color-mix(in srgb, var(--code-definition) 18%, transparent) !important',
      },
      '.cm-laneCard-key': {
        minWidth: '2ch',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontWeight: '600',
      },
      '.cm-laneCard-name': {
        color: 'var(--code-definition)',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      },
      '.cm-laneCard-inline': {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        whiteSpace: 'pre',
      },
      '.cm-laneCard-line': { marginLeft: 'auto', color: 'var(--muted-foreground)' },
      '.cm-laneCard-code': { padding: '2px 4px 4px 0' },
      '.cm-laneCard-item': { display: 'flex', alignItems: 'center' },
      '.cm-laneCard-item .cm-laneCard-row': { flex: '1', minWidth: '0' },
      '.cm-laneCard-play, .cm-laneCard-loop': {
        padding: '1px 8px !important',
        borderRadius: '4px',
        color: 'var(--muted-foreground) !important',
      },
      '.cm-laneCard-play:hover, .cm-laneCard-loop:hover': { color: 'var(--foreground) !important' },
      '.cm-laneCard-play:disabled': { opacity: '0.4', cursor: 'default !important' },
      '.cm-laneCard-loop': { marginLeft: 'auto' },
      '.cm-laneCard-loop[aria-pressed="true"]': {
        color: 'var(--foreground) !important',
        backgroundColor: 'var(--muted) !important',
      },
      '.cm-laneCard-error': {
        padding: '4px 10px',
        color: 'var(--destructive)',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        whiteSpace: 'pre-wrap',
      },
      '.cm-laneCard-code .cm-editor': { maxHeight: 'none' },
      '.cm-laneCard-actions': {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        padding: '2px 10px 4px',
      },
      '.cm-laneCard-draft': { marginRight: 'auto', color: 'var(--muted-foreground)' },
      '.cm-laneCard-save, .cm-laneCard-discard': {
        padding: '1px 10px !important',
        borderRadius: '4px',
        border: '1px solid var(--border) !important',
      },
      '.cm-laneCard-save': {
        backgroundColor: 'var(--primary) !important',
        color: 'var(--primary-foreground) !important',
        borderColor: 'var(--primary) !important',
      },
      '.cm-laneCard-save:disabled, .cm-laneCard-discard:disabled': {
        opacity: '0.4',
        cursor: 'default !important',
      },
      '.cm-laneCard-notice': {
        padding: '4px 10px',
        color: 'var(--muted-foreground)',
        fontStyle: 'italic',
      },
    }),
  ];
}
