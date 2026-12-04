import {
  describeScale,
  ROOTS,
  SCALE_IDS,
  SCALES,
  supportsChords,
  type Root,
  type ScaleId,
  type TrackClock,
} from '@streusel/pattern-gen';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { cn } from '../../lib/utils';
import { useConfirm } from '../tracks/useConfirm';
import { ClipEditor } from './ClipEditor';
import { defaultBpm, RecordPanel } from './RecordPanel';
import { useCapture } from './useCapture';
import type { usePlayer } from '../player/usePlayer';
import { MAX_OCTAVE, MIN_OCTAVE, octaveStart } from './keyboard-model';
import { Keyboard } from './Keyboard';
import { SoundPicker } from './SoundPicker';
import { useKeys, type KeysSound } from './useKeys';
import type { KeysSettings } from './useKeysPrefs';

const selectClass =
  'h-8 rounded-md border border-border bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';

/** Why chord mode is off for this scale, or null when it's available. */
export function chordModeUnavailable(scale: ScaleId): string | null {
  if (scale === 'chromatic') return 'Chord mode needs a scale.';
  if (!supportsChords(scale)) return 'Chord mode needs a seven-note scale.';
  return null;
}

/** How far ahead the metronome's first click is scheduled, so it's never late. */
const METRONOME_LEAD_MS = 150;

/**
 * The Keys drawer under Create's editor (#100): pick a pitched sound, a key and scale, and play notes
 * or the scale's chords on the keyboard. Keys keeps the last 30 seconds of playing; Record turns it
 * into a clip the user trims, then inserts at the cursor or saves as a pattern (#119). Sound goes only
 * through the preview-only player, and a clip is only ever code text in the editor or a saved pattern.
 */
export function KeysDrawer({
  player,
  settings,
  update,
  active,
  code = '',
  insert = () => undefined,
  stopCreate = () => undefined,
  savePattern,
  trackClock,
  onPendingClip,
}: {
  player: ReturnType<typeof usePlayer>;
  settings: KeysSettings;
  update(patch: Partial<KeysSettings>): void;
  /** The drawer is open and Create is the page: otherwise everything held is released. */
  active: boolean;
  /** The editor's current text (for the default tempo and the tempo note). */
  code?: string;
  /** Inserts code at the cursor as one undo step (Create's shared insert; never plays). */
  insert?(code: string): void;
  /** Stops Create's playback (playing a clip does). */
  stopCreate?(): void;
  /** Create's Save as pattern for exactly `code`; `onSaved` runs once it's saved. */
  savePattern?(code: string, options: { description: string; onSaved(): void }): void;
  /** Where Create's playing track is (#119): clips played over it start on its bar line. */
  trackClock?(): TrackClock | null;
  /** Told whether a clip is open that hasn't been inserted or saved (closing the drawer then asks). */
  onPendingClip?(pending: boolean): void;
}) {
  const keys = useKeys(player, settings, active);
  const { confirm, dialog } = useConfirm();
  const capture = useCapture({ enabled: active, trackClock });
  const { listen } = keys;
  useEffect(() => {
    listen(capture.onNote);
    return () => listen(null);
  }, [listen, capture.onNote]);
  const clip = capture.clip;
  const pending = clip !== null && !clip.inserted && !clip.saved;
  useEffect(() => onPendingClip?.(pending), [pending, onPendingClip]);
  const [message, setMessage] = useState<string | null>(null);

  // Tempo: the file's stated tempo (or 120) until the user changes it in this drawer.
  const [bpmOverride, setBpmOverride] = useState<number | null>(null);
  const bpm = bpmOverride ?? defaultBpm(code);

  // The metronome clicks continuously at the tempo while it's on and the drawer is open (#119). A
  // `stop` to the player silences it too, so stopping a clip restarts it.
  const [metronomeRun, setMetronomeRun] = useState(0);
  const { startMetronome, stopMetronome } = player;
  useEffect(() => {
    if (!active || !settings.metronome) return;
    startMetronome(performance.timeOrigin + performance.now() + METRONOME_LEAD_MS, bpm);
    return () => stopMetronome();
  }, [active, settings.metronome, bpm, metronomeRun, startMetronome, stopMetronome]);
  const stopPlayer = useCallback(() => {
    player.stop();
    setMetronomeRun((n) => n + 1);
  }, [player]);

  const keepClipOk = async (action: 'Replace' | 'Discard') =>
    !pending ||
    (await confirm({
      title: `${action} this clip?`,
      description:
        'It hasn’t been inserted into the file or saved as a pattern, so it will be lost.',
      confirmLabel: action,
      destructive: true,
    }));

  const record = async () => {
    if (!keys.active) return;
    if (!(await keepClipOk('Replace'))) return;
    const ok = capture.record(
      { ...keys.active, root: settings.root, scale: settings.scale },
      { fallbackBpm: bpm, grid: settings.grid },
    );
    setMessage(ok ? null : 'Nothing played in the last 30 seconds.');
  };
  const id = useId();
  const chordsOff = chordModeUnavailable(settings.scale);
  const [octaves, setOctaves] = useState(2);

  // A sound that failed to load isn't kept as the choice: the previous one stays in use. Once per
  // failure, so an unstable `update` can't loop.
  const handledFailure = useRef<KeysSound | null>(null);
  useEffect(() => {
    if (!keys.failed || !keys.active || handledFailure.current === keys.failed) return;
    handledFailure.current = keys.failed;
    update({ sound: keys.active });
  }, [keys.failed, keys.active, update]);

  const low = octaveStart(settings.octave);
  const octaveOf = (midi: number) => Math.floor(midi / 12) - 1;
  const range = `C${octaveOf(low)}–B${octaveOf(low + 12 * octaves - 1)}`;

  return (
    <section
      aria-label="Keys"
      className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto bg-card px-3 py-2"
    >
      {dialog}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="sr-only">Keys</h2>
        <SoundPicker
          catalog={player.catalog}
          active={keys.active}
          loading={keys.loading}
          failed={keys.failed}
          disabled={!keys.ready}
          onChoose={(sound) => update({ sound })}
        />
        <label className="flex items-center gap-1 text-sm">
          <span>Key</span>
          <select
            className={selectClass}
            value={settings.root}
            onChange={(e) => update({ root: e.target.value as Root })}
          >
            {ROOTS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1 text-sm">
          <span>Scale</span>
          <select
            className={selectClass}
            value={settings.scale}
            onChange={(e) => update({ scale: e.target.value as ScaleId })}
          >
            {SCALE_IDS.map((s) => (
              <option key={s} value={s}>
                {SCALES[s].label}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="flex items-center gap-2 text-sm" aria-describedby={`${id}-chords`}>
          <legend className="sr-only">Chord mode</legend>
          <label className={cn('flex items-center gap-1', chordsOff && 'opacity-50')}>
            <input
              type="checkbox"
              checked={settings.chordMode && !chordsOff}
              disabled={!!chordsOff}
              onChange={(e) => update({ chordMode: e.target.checked })}
            />
            Chord mode
          </label>
          {(['triad', 'seventh'] as const).map((size) => (
            <label
              key={size}
              className={cn(
                'flex items-center gap-1',
                (chordsOff || !settings.chordMode) && 'opacity-50',
              )}
            >
              <input
                type="radio"
                name={`${id}-size`}
                checked={settings.chordSize === size}
                disabled={!!chordsOff || !settings.chordMode}
                onChange={() => update({ chordSize: size })}
              />
              {size === 'triad' ? 'Triads' : '7ths'}
            </label>
          ))}
          {chordsOff && (
            <span id={`${id}-chords`} className="text-xs text-muted-foreground">
              {chordsOff}
            </span>
          )}
        </fieldset>
        <label className="flex items-center gap-1 text-sm">
          <input
            type="checkbox"
            checked={settings.oneKey}
            onChange={(e) => update({ oneKey: e.target.checked })}
          />
          One key at a time
        </label>
        <div className="flex items-center gap-1 text-sm" role="group" aria-label="Octave">
          <Button
            size="sm"
            variant="outline"
            aria-label="Octave down"
            disabled={settings.octave <= MIN_OCTAVE}
            onClick={() => update({ octave: settings.octave - 1 })}
          >
            −
          </Button>
          <span aria-live="polite" className="min-w-16 text-center tabular-nums">
            {range}
          </span>
          <Button
            size="sm"
            variant="outline"
            aria-label="Octave up"
            disabled={settings.octave >= MAX_OCTAVE}
            onClick={() => update({ octave: settings.octave + 1 })}
          >
            +
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {describeScale(settings.root, settings.scale)}
      </p>
      {!keys.ready && <p className="text-sm text-muted-foreground">Loading sounds…</p>}
      <RecordPanel
        paused={capture.paused}
        filledMs={capture.filled}
        onPause={capture.setPaused}
        onClear={() => {
          capture.clear();
          setMessage('Capture cleared.');
        }}
        bpm={bpm}
        onBpm={setBpmOverride}
        grid={settings.grid}
        metronome={settings.metronome}
        onSettings={update}
        canRecord={!!keys.active}
        onRecord={() => void record()}
        message={message}
      />
      {clip && (
        <ClipEditor
          clip={clip}
          player={player}
          fileCode={code}
          stopCreate={stopCreate}
          stopPlayer={stopPlayer}
          onMoveBoundary={capture.moveBoundary}
          onDragBoundary={capture.moveBoundaryTo}
          onTempo={capture.setClipTempo}
          onGrid={capture.setClipGrid}
          onInsert={(text) => {
            insert(text);
            capture.markInserted();
          }}
          onSave={
            savePattern
              ? (text) =>
                  savePattern(text, {
                    description:
                      'Saves this Keys clip to Patterns, so you can insert it into any track.',
                    onSaved: capture.markSaved,
                  })
              : undefined
          }
          onDiscard={() => {
            void keepClipOk('Discard').then((ok) => ok && capture.discard());
          }}
        />
      )}
      <Keyboard
        settings={settings}
        disabled={!keys.active}
        pressed={keys.pressed}
        press={keys.press}
        release={keys.release}
        releaseAll={keys.releaseAll}
        setOctave={(octave) => update({ octave })}
        octaves={octaves}
        onOctaves={setOctaves}
      />
    </section>
  );
}
