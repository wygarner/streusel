import {
  describeScale,
  ROOTS,
  SCALE_IDS,
  SCALES,
  supportsChords,
  type Root,
  type ScaleId,
} from '@streusel/pattern-gen';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { cn } from '../../lib/utils';
import { KeysSound as KeysSoundSchema } from '../../protocol/player';
import { useConfirm } from '../tracks/useConfirm';
import { codeFor, defaultBpm, RecordPanel, type TakeMeta } from './RecordPanel';
import { useRecorder } from './useRecorder';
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

/**
 * The Keys drawer under Create's editor (#100): pick a pitched sound, a key and scale, and play notes
 * or the scale's chords on the keyboard; record a take live and insert it at the cursor. Sound goes
 * only through the preview-only player, and a take is only ever code text in the editor.
 */
export function KeysDrawer({
  player,
  settings,
  update,
  active,
  code = '',
  insert = () => undefined,
  stopCreate = () => undefined,
  onRecordingChange,
  onPendingTake,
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
  /** Stops Create's playback (recording and Play take do). */
  stopCreate?(): void;
  /** Told when a recording starts and ends (Create disables Play meanwhile). */
  onRecordingChange?(recording: boolean): void;
  /** Told whether there is a take that hasn't been inserted (closing the drawer then asks). */
  onPendingTake?(pending: boolean): void;
}) {
  const keys = useKeys(player, settings, active);
  const { confirm, dialog } = useConfirm();
  const recorder = useRecorder({
    now: () => performance.timeOrigin + performance.now(),
    startMetronome: player.startMetronome,
    stopSound: player.stop,
    heldNotes: keys.heldNotes,
  });
  const { listen } = keys;
  useEffect(() => {
    listen(recorder.onNote);
    return () => listen(null);
  }, [listen, recorder.onNote]);
  const busy = recorder.state.kind !== 'idle';
  useEffect(() => onRecordingChange?.(busy), [busy, onRecordingChange]);
  const pending = recorder.take !== null && recorder.take.notes > 0 && !recorder.take.inserted;
  useEffect(() => onPendingTake?.(pending), [pending, onPendingTake]);

  // Tempo: the file's stated tempo (or 120) until the user changes it in this drawer.
  const [bpmOverride, setBpmOverride] = useState<number | null>(null);
  const bpm = bpmOverride ?? defaultBpm(code);
  const [meta, setMeta] = useState<TakeMeta | null>(null);
  const [playingTake, setPlayingTake] = useState(false);
  useEffect(() => {
    if (player.status.kind !== 'playing' && player.status.kind !== 'starting')
      setPlayingTake(false);
  }, [player.status.kind]);

  // Leaving Create (or closing the drawer) stops a recording and discards the take.
  const { cancel, discard } = recorder;
  useEffect(() => {
    if (active) return;
    cancel();
    discard();
  }, [active, cancel, discard]);

  const record = useCallback(() => {
    if (!keys.active) return;
    stopCreate();
    setMeta({ ...keys.active, root: settings.root, scale: settings.scale });
    setPlayingTake(false);
    recorder.discard();
    recorder.record({
      bpm,
      bars: settings.bars,
      grid: settings.grid,
      metronome: settings.metronome,
    });
  }, [keys.active, stopCreate, settings, bpm, recorder]);

  const keepTakeOk = async (action: string) =>
    !pending ||
    (await confirm({
      title: `${action} this take?`,
      description: 'It hasn’t been inserted into the file, so it will be lost.',
      confirmLabel: action,
      destructive: true,
    }));

  const playTake = () => {
    const t = recorder.take;
    if (!t || !meta) return;
    stopCreate();
    setPlayingTake(true);
    const sound = KeysSoundSchema.parse(meta);
    player.playTake({
      ...sound,
      bpm: t.bpm,
      grid: t.take.grid,
      bars: t.take.bars as (typeof settings)['bars'],
      root: meta.root,
      scale: meta.scale,
      steps: t.take.steps,
    });
  };
  const insertTake = () => {
    const t = recorder.take;
    const text = t && meta ? codeFor(t, meta) : null;
    if (!text) return;
    insert(text);
    recorder.markInserted();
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
      onKeyDown={(e) => {
        // Escape cancels a recording (count-in included).
        if (e.key === 'Escape' && busy) {
          e.preventDefault();
          recorder.cancel();
        }
      }}
    >
      {dialog}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="sr-only">Keys</h2>
        <SoundPicker
          catalog={player.catalog}
          active={keys.active}
          loading={keys.loading}
          failed={keys.failed}
          disabled={!keys.ready || busy}
          onChoose={(sound) => update({ sound })}
        />
        <label className="flex items-center gap-1 text-sm">
          <span>Key</span>
          <select
            className={selectClass}
            disabled={busy}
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
            disabled={busy}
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
              disabled={!!chordsOff || busy}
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
                disabled={!!chordsOff || !settings.chordMode || busy}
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
        state={recorder.state}
        take={recorder.take}
        meta={meta}
        code={code}
        bpm={bpm}
        onBpm={setBpmOverride}
        bars={settings.bars}
        grid={settings.grid}
        metronome={settings.metronome}
        onSettings={update}
        canRecord={!!keys.active}
        playing={playingTake}
        onRecord={() => {
          void keepTakeOk('Replace').then((ok) => ok && record());
        }}
        onStop={recorder.stop}
        onCancel={recorder.cancel}
        onPlayTake={playTake}
        onInsert={insertTake}
        onReRecord={() => {
          void keepTakeOk('Replace').then((ok) => ok && record());
        }}
        onDiscard={() => {
          void keepTakeOk('Discard').then((ok) => ok && recorder.discard());
        }}
      />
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
