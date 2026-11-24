import {
  describeScale,
  ROOTS,
  SCALE_IDS,
  SCALES,
  supportsChords,
  type Root,
  type ScaleId,
} from '@streusel/pattern-gen';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { cn } from '../../lib/utils';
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
 * or the scale's chords on the keyboard. Sound goes only through the preview-only player.
 */
export function KeysDrawer({
  player,
  settings,
  update,
  active,
}: {
  player: ReturnType<typeof usePlayer>;
  settings: KeysSettings;
  update(patch: Partial<KeysSettings>): void;
  /** The drawer is open and Create is the page: otherwise everything held is released. */
  active: boolean;
}) {
  const keys = useKeys(player, settings, active);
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
