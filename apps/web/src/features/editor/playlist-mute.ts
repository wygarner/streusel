import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import {
  ChangeSet,
  EditorState,
  StateEffect,
  StateField,
  type Extension,
  type Range,
} from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { playlistField, playlistSection, type PlaylistSection } from './playlist-section';

/**
 * Muting playlist lanes (2026-12-04, operator): a speaker button before each lane's name. Muting is
 * for this session only: the file doesn't change. The muted lanes play as rests: the code sent to the
 * player has their rows' letters turned into `-`, the same length, so highlights and sliders still
 * map. Nothing is evaluated here.
 */

export const toggleMute = StateEffect.define<string>();

/** The muted lanes, by name. A new document (Open, New) starts with none. */
export const mutedField = StateField.define<ReadonlySet<string>>({
  create: () => new Set(),
  update(value, tr) {
    let next = value;
    for (const e of tr.effects)
      if (e.is(toggleMute)) {
        const s = new Set(next);
        if (s.has(e.value)) s.delete(e.value);
        else s.add(e.value);
        next = s;
      }
    return next;
  },
});

/** `code` with the rows of `lanes` played as rests: every letter of their strings becomes `-`. */
export function muteLanes(code: string, lanes: readonly string[]): string {
  if (!lanes.length) return code;
  const state = EditorState.create({ doc: code, extensions: javascript() });
  ensureSyntaxTree(state, state.doc.length, 2000);
  const section = playlistSection(state.update({}).state);
  return section ? muteIn(code, section, lanes) : code;
}

function muteIn(code: string, section: PlaylistSection, lanes: readonly string[]): string {
  const muted = new Set(lanes);
  const specs = section.lanes
    .filter((r) => muted.has(r.key))
    .map((r) => ({
      from: r.content.from,
      to: r.content.to,
      insert: code.slice(r.content.from, r.content.to).replace(/[A-Za-z]/g, '-'),
    }));
  return ChangeSet.of(specs, code.length)
    .apply(EditorState.create({ doc: code }).doc)
    .toString();
}

/** Maps the muted code's positions to the document's: the identity, since lengths are kept. */
export const sameLength = (code: string) => ChangeSet.empty(code.length).desc;

class MuteButton extends WidgetType {
  constructor(
    readonly lane: string,
    readonly muted: boolean,
  ) {
    super();
  }
  eq(other: MuteButton) {
    return other.lane === this.lane && other.muted === this.muted;
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement('span');
    wrap.className = 'cm-playlistMute-slot';
    const b = wrap.appendChild(document.createElement('button'));
    b.type = 'button';
    b.className = 'cm-playlistMute';
    b.setAttribute('aria-label', `Mute ${this.lane}`);
    b.setAttribute('aria-pressed', String(this.muted));
    b.title = this.muted ? `Unmute ${this.lane}` : `Mute ${this.lane}`;
    // The icon is drawn by CSS, so the row's text (copy, find, tests) has no extra characters.
    b.dataset.icon = this.muted ? 'muted' : 'on';
    const toggle = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      view.dispatch({ effects: toggleMute.of(this.lane) });
    };
    // On mousedown, so the editor doesn't move the cursor; click covers the keyboard.
    b.addEventListener('mousedown', (e) => {
      if (e.button === 0) toggle(e);
    });
    b.addEventListener('click', (e) => {
      if (e.detail === 0) toggle(e);
    });
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

const mutedLine = Decoration.line({ class: 'cm-playlistMuted' });

function buttons(state: EditorState): DecorationSet {
  const section = state.field(playlistField, false);
  if (!section) return Decoration.none;
  const muted = state.field(mutedField);
  const out: Range<Decoration>[] = [];
  for (const row of section.lanes) {
    const line = state.doc.lineAt(row.prop.from);
    const on = muted.has(row.key);
    out.push(Decoration.widget({ widget: new MuteButton(row.key, on), side: -1 }).range(line.from));
    if (on) out.push(mutedLine.range(line.from));
  }
  return Decoration.set(out, true);
}

const buttonsField = StateField.define<DecorationSet>({
  create: buttons,
  update(value, tr) {
    const changed =
      tr.docChanged ||
      tr.startState.field(mutedField) !== tr.state.field(mutedField) ||
      tr.startState.field(playlistField, false) !== tr.state.field(playlistField, false);
    return changed ? buttons(tr.state) : value;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export function playlistMute(): Extension {
  return [
    mutedField,
    buttonsField,
    EditorView.theme({
      // No width of its own: it sits over the row's indentation, so columns don't move.
      '.cm-playlistMute-slot': {
        position: 'relative',
        display: 'inline-block',
        width: '0',
        height: '1lh',
        verticalAlign: 'top',
      },
      '.cm-playlistMute': {
        position: 'absolute',
        left: '0',
        top: '0',
        width: '2ch',
        height: '100%',
        padding: '0',
        border: 'none',
        background: 'none',
        fontSize: '0.75em',
        lineHeight: '1',
        cursor: 'pointer',
        opacity: '0.55',
      },
      '.cm-playlistMute::before': { content: '"🔊"' },
      '.cm-playlistMute[data-icon="muted"]::before': { content: '"🔇"' },
      '.cm-playlistMute:hover, .cm-playlistMute[aria-pressed="true"]': { opacity: '1' },
      '.cm-playlistMute:focus-visible': { outline: '2px solid var(--ring)' },
      '.cm-playlistMuted .cm-playlistSteps': { opacity: '0.4' },
    }),
  ];
}
