import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import {
  EditorView,
  ViewPlugin,
  keymap,
  showTooltip,
  type PluginValue,
  type Tooltip,
} from '@codemirror/view';
import { variableAt } from './code-scopes';
import { goToFooter, renderDefinition } from './definition-card';
import { HOVER_DOCS_DELAY_MS } from './hover-docs';
import { referencedDefinitions, stepAt, type Clip, type Range, type Step } from './lane-targets';

/**
 * The lane card (#213, spec §9): resting on a step letter in a playlist row lists the lane's clips.
 * From there the user drills into a clip's definition, the instruments it uses, theirs, and back.
 *
 * One tooltip, opened and closed here rather than by `hoverTooltip`, so it can stay open while it
 * has focus and be used from the keyboard. Reads the syntax tree only; text only, never HTML.
 */

/** How long the pointer may be away from both the letter and the card before it closes. */
export const LANE_CARD_LEAVE_MS = 300;
const FIRST_LINE_CHARS = 40;

const openCard = StateEffect.define<Step>();
const closeCard = StateEffect.define<null>();

/** The step the card is open for, or null. Any edit closes it. */
export const laneCardField = StateField.define<Step | null>({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) {
      if (e.is(openCard)) return e.value;
      if (e.is(closeCard)) return null;
    }
    return tr.docChanged ? null : value;
  },
  provide: (f) =>
    showTooltip.from(f, (step): Tooltip | null =>
      step
        ? {
            pos: step.from,
            end: step.to,
            above: false,
            create: (view) => new LaneCard(view, step),
          }
        : null,
    ),
});

/** Opens the card for the step letter at `pos`. Returns false when there is none. */
export function openLaneCard(view: EditorView, pos: number): boolean {
  const step = stepAt(view.state, pos);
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

type Level = { kind: 'lane' } | { kind: 'def'; name: string; target: Range };

/** The card's DOM and its drill-down path. Lives as long as the tooltip. */
class LaneCard {
  dom: HTMLElement;
  private path: Level[];

  constructor(
    private view: EditorView,
    private step: Step,
  ) {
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
      // Focus left for somewhere else on the page.
      if (next) closeLaneCard(this.view);
    });
    this.render(false);
  }

  /** Tags the tooltip box, so the card's colours outrank CodeMirror's light/dark tooltip theme. */
  mount() {
    this.dom.parentElement?.classList.add('cm-tooltip-laneCard');
  }

  private get level(): Level {
    return this.path[this.path.length - 1]!;
  }

  private onKey(e: KeyboardEvent) {
    const rows = [...this.dom.querySelectorAll<HTMLElement>('[data-row]:not([aria-disabled])')];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    let handled = true;
    if (e.key === 'Escape') closeLaneCard(this.view);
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
    this.path.push(level);
    this.render(true);
  }

  private back() {
    if (this.path.length > 1) this.path.pop();
    this.render(true);
  }

  private toDepth(depth: number) {
    this.path.length = depth + 1;
    this.render(true);
  }

  /** Redraws the current level. With `focus`, keyboard focus moves to its first row. */
  private render(focus: boolean) {
    const { state } = this.view;
    this.dom.textContent = '';
    this.dom.append(this.header());
    const body = this.dom.appendChild(document.createElement('div'));
    body.className = 'cm-laneCard-body';
    const level = this.level;
    if (level.kind === 'lane') body.append(this.clipList(state, this.step.clips ?? []));
    else {
      body.append(renderDefinition(state, level.target));
      body.append(this.nameList(state, level.target));
      this.dom.append(
        goToFooter(this.view, level.target, this.step.from, () => closeLaneCard(this.view)),
      );
    }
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
    return header;
  }

  private clipList(state: EditorState, clips: Clip[]): HTMLElement {
    const list = document.createElement('div');
    list.className = 'cm-laneCard-list';
    list.setAttribute('role', 'list');
    for (const clip of clips) {
      const label = clip.name ?? firstLine(state, clip.value);
      const row = this.row(
        () => this.open({ kind: 'def', name: clip.name ?? clip.key, target: clip.target }),
        clip.target,
      );
      if (clip === this.step.clip) {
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
      list.append(row);
    }
    return list;
  }

  private nameList(state: EditorState, target: Range): HTMLElement {
    const names = referencedDefinitions(state, target);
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
    if (card && !card.contains(e.target as Node)) closeLaneCard(this.view);
  };
  private onScroll = () => {
    if (this.view.state.field(laneCardField, false)) closeLaneCard(this.view);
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
    if (step && open && step.from === open.from) {
      this.cancelOpen();
      this.cancelClose();
      return;
    }
    if (open) this.scheduleClose();
    if (!step) return this.cancelOpen();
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

  /** The step letter the pointer is actually over (not just nearest to). */
  private stepUnder(e: MouseEvent): Step | null {
    const pos = this.view.posAtCoords({ x: e.clientX, y: e.clientY });
    if (pos === null) return null;
    const step = stepAt(this.view.state, pos);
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
      // While the card has keyboard focus it stays open (spec §9).
      if (cardDom(this.view)?.contains(document.activeElement)) return;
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

/** The lane card. Lives in the hover-docs compartment, so the Hover docs toggle covers it. */
export function laneCard(): Extension {
  return [
    laneCardField,
    ViewPlugin.fromClass(LaneHover),
    keymap.of([{ key: 'Escape', run: closeLaneCard }]),
    EditorView.theme({
      '.cm-tooltip.cm-tooltip-laneCard': {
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
    }),
  ];
}
