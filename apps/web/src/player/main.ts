// The sandboxed player. Runs in <iframe sandbox="allow-scripts"> (opaque origin, no app access).
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import * as tonal from '@strudel/tonal';
import { getFontBufferSource, registerSoundfonts, setSoundfontUrl } from '@strudel/soundfonts';
import { transpiler } from '@strudel/transpiler';
import * as webaudio from '@strudel/webaudio';
import { barMs, GRID_STEPS, takePlaybackCode, type Take } from '@streusel/pattern-gen';
import {
  readFromParent,
  SoundName,
  truncate,
  type CatalogEntry,
  type CatalogGroup,
  type GroupId,
  type ParentToPlayer,
  type PlayerToParent,
} from '../protocol/player';
import { previewCode } from '../sounds/previews';
import {
  DRUM_MACHINE_ALIASES,
  GROUP_IDS,
  KIT,
  KIT_SOUNDS,
  MAP_SOURCES,
  SOUNDFONT_URL,
  pinMap,
  type SampleMap,
} from '../sounds/sources';
import {
  afterEvaluate,
  beforeEvaluate,
  clearVisuals,
  createDrawer,
  freezeVisuals,
  redrawVisuals,
  setSlider,
  setupVisuals,
} from './visuals';
import { trackClock } from './clock';
import { activeRanges, rangesKey } from './highlights';
import { KeysVoices, Metronome } from './keys';
import { inLoop, songCycle, type LoopRange } from '../protocol/loop';
import { bounded, getLoop, getUntil, looped, setLoop, setUntil } from './loop';
import { hasTicked, heldCycle, isStarted, seekTo, startFrom } from './transport';

type SoundData = {
  type?: string;
  samples?: string[] | Record<string, string[]>;
  tables?: string[];
  fonts?: string[];
};
type SoundRegistration = { data?: SoundData };
const post = (msg: PlayerToParent) => window.parent.postMessage(msg, '*');
const errorMessage = (error: unknown) =>
  truncate(error instanceof Error ? error.message : String(error));
const soundEntries = () => webaudio.soundMap.get();
const owner = new Map<string, GroupId>();

function registerAndOwn(group: GroupId, register: () => void | Promise<void>): Promise<string[]> {
  const before = { ...soundEntries() };
  return Promise.resolve(register()).then(() => {
    const after = soundEntries();
    const changed = Object.keys(after).filter((name) => before[name] !== after[name]);
    for (const name of changed) owner.set(name, group);
    return changed;
  });
}

function variants(registration: SoundRegistration | undefined): number | undefined {
  const samples = registration?.data?.samples;
  if (Array.isArray(samples)) return samples.length > 1 ? samples.length : undefined;
  if (samples && typeof samples === 'object') {
    const count = Object.values(samples).reduce((total, files) => total + files.length, 0);
    return count > 1 ? count : undefined;
  }
  const fonts = registration?.data?.fonts;
  if (fonts && fonts.length > 1) return fonts.length;
  const tables = registration?.data?.tables;
  return tables && tables.length > 1 ? tables.length : undefined;
}

function plainEntries(group: GroupId): CatalogEntry[] {
  return [...owner.entries()]
    .filter(
      ([name, value]) => value === group && name !== '_base' && SoundName.safeParse(name).success,
    )
    .map(([name]) => ({ name, variants: variants(soundEntries()[name]) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function drumMachineEntries(map: SampleMap): CatalogEntry[] {
  const banks = new Map<string, string[]>();
  for (const key of Object.keys(map)) {
    if (key === '_base') continue;
    const split = key.lastIndexOf('_');
    if (split < 1) continue;
    const bank = key.slice(0, split);
    const drum = key.slice(split + 1);
    if (!SoundName.safeParse(bank).success || !SoundName.safeParse(drum).success) continue;
    if (!banks.has(bank)) banks.set(bank, []);
    banks.get(bank)!.push(drum);
  }
  const result: CatalogEntry[] = [...banks].map(([name, drums]) => ({
    name,
    drums: [...new Set(drums)].sort(),
  }));
  result.push(...KIT_SOUNDS.map((name) => ({ name })));
  return result.sort((a, b) => a.name.localeCompare(b.name));
}

async function fetchMap(source: (typeof MAP_SOURCES)[number]): Promise<SampleMap> {
  const response = await fetch(source.mapUrl);
  if (!response.ok) throw new Error('sample map request failed');
  return pinMap(await response.json(), source.pinnedBase);
}

async function loadSounds(): Promise<CatalogGroup[]> {
  await registerAndOwn('synths', () => webaudio.registerSynthSounds());
  await registerAndOwn('zzfx', () => webaudio.registerZZFXSounds());
  setSoundfontUrl(SOUNDFONT_URL);
  await registerAndOwn('gm', () => registerSoundfonts());
  const settled = await Promise.allSettled(MAP_SOURCES.map(fetchMap));
  const maps = new Map<GroupId, SampleMap>();
  const unavailable = new Set<GroupId>();
  MAP_SOURCES.forEach((source, index) => {
    const result = settled[index]!;
    if (result.status === 'fulfilled') maps.set(source.group, result.value);
    else {
      unavailable.add(source.group);
      console.warn('Sound source unavailable', { group: source.group });
    }
  });
  for (const source of MAP_SOURCES) {
    const map = maps.get(source.group);
    if (!map) continue;
    try {
      await registerAndOwn(source.group, () => webaudio.samples(map));
    } catch {
      maps.delete(source.group);
      unavailable.add(source.group);
      console.warn('Sound source registration failed', { group: source.group });
    }
  }
  await webaudio.aliasBank(DRUM_MACHINE_ALIASES);
  const machines = maps.get('drum-machines');
  if (machines) {
    const kit: Record<string, string[]> = {};
    for (const name of KIT_SOUNDS) {
      const files = machines[`${KIT}_${name}`];
      if (Array.isArray(files)) kit[name] = files;
    }
    try {
      await registerAndOwn('drum-machines', () => webaudio.samples(kit, machines._base));
    } catch {
      unavailable.add('drum-machines');
      console.warn('TR-909 kit registration failed', { group: 'drum-machines' });
    }
  }
  return GROUP_IDS.map((id): CatalogGroup => {
    if (unavailable.has(id)) return { id, status: 'unavailable' };
    return {
      id,
      status: 'ok',
      entries: id === 'drum-machines' && machines ? drumMachineEntries(machines) : plainEntries(id),
    };
  });
}

let catalog: CatalogGroup[] = GROUP_IDS.map((id) => ({ id, status: 'unavailable' }));
const fallbackCatalog = (): CatalogGroup[] =>
  GROUP_IDS.map((id) =>
    id === 'synths' || id === 'zzfx' || id === 'gm'
      ? { id, status: 'ok', entries: plainEntries(id) }
      : { id, status: 'unavailable' },
  );
let lastEvalError: unknown = null;
let lastWidgets: unknown[] = [];
/** The Create evaluation whose code is playing, or null (a preview, or stopped): highlights refer to it. */
let highlightId: string | null = null;
let lastHighlight = '';
/** Events of the pattern that played before the current one: their locations refer to older code. */
let staleHaps = new WeakSet<object>();
function postHighlights(haps: unknown[], time: number): void {
  if (highlightId === null) return;
  let ranges: ReturnType<typeof activeRanges>;
  try {
    const current = haps.filter((hap) => typeof hap !== 'object' || !staleHaps.has(hap as object));
    ranges = activeRanges(current, time);
  } catch {
    ranges = [];
  }
  const key = rangesKey(ranges);
  if (key === lastHighlight) return;
  lastHighlight = key;
  post({ v: 1, type: 'highlight', id: highlightId, ranges });
}
function clearHighlights(): void {
  highlightId = null;
  lastHighlight = '';
}
const drawer = createDrawer(postHighlights);
const repl = webaudio.webaudioRepl({
  transpiler,
  editPattern: (pattern) => bounded(looped(pattern)),
  onEvalError: (error: unknown) => {
    lastEvalError = error;
  },
  afterEval: ({ meta }) => {
    lastWidgets = meta?.widgets ?? [];
    drawer.invalidate(repl.scheduler);
  },
  onToggle: (started) => {
    if (started) drawer.start(repl.scheduler);
    else drawer.stop();
  },
});
const ctx = webaudio.getAudioContext();
const keys = new KeysVoices({
  ctx,
  getSound: (name) => webaudio.getSound(name),
  connectToDestination: (node) => webaudio.connectToDestination(node, [0, 1]),
});
// The first pinned jvbass sample is the one SuperDough uses for live notes (`n` defaults to 0).
// These points enclose one stable tail cycle with matching sample value and slope, so the attack is
// heard once and the held tone continues without replaying it. Fractions are relative to the buffer.
const JVBASS_SUSTAIN_LOOP = { begin: 0.172129, end: 0.220022 } as const;
const metronome = new Metronome(ctx);
let audioReady: Promise<void> | null = null;
/** Audio has started, worklets included: a note can play without waiting for it. */
let audioStarted = false;
type Pending = Extract<ParentToPlayer, { type: 'evaluate' | 'preview' | 'take' }>;
type MetronomeMsg = Extract<ParentToPlayer, { type: 'metronome' }>;
/** Keys notes waiting for audio to start, by voice; `released` once their key-off has arrived. */
const waitingNotes = new Map<number, { released: boolean }>();
/** A metronome asked for before audio could start; it starts when audio does. */
let waitingMetronome: MetronomeMsg | null = null;
let pending: Pending | null = null;
let previewTimer: ReturnType<typeof setTimeout> | null = null;

function cancelPreview(): void {
  if (previewTimer !== null) clearTimeout(previewTimer);
  previewTimer = null;
}
async function startAudio(): Promise<boolean> {
  void ctx.resume().catch(() => undefined);
  for (let i = 0; i < 10 && ctx.state !== 'running'; i++)
    await new Promise((resolve) => setTimeout(resolve, 30));
  if (ctx.state !== 'running') return false;
  audioReady ??= webaudio.initAudio();
  await audioReady;
  audioStarted = true;
  startWaitingMetronome();
  return true;
}
function startMetronome(msg: MetronomeMsg): void {
  if (!metronome.start(msg.startAt, msg.bpm, msg.beats)) console.warn('Keys metronome rejected');
}
function startWaitingMetronome(): void {
  const msg = waitingMetronome;
  waitingMetronome = null;
  if (!msg) return;
  // Audio may have started after the time asked for: click from now on rather than refuse it.
  const soonest = performance.timeOrigin + performance.now() + 50;
  startMetronome({ ...msg, startAt: Math.max(msg.startAt, soonest) });
}
/** Ends every Keys note, including those still waiting for audio. */
function endNotes(): void {
  waitingNotes.clear();
  keys.allOff();
}
/** Shows the start button, here and (by `audio_blocked`) the frame it's in. */
function showBlocked(id?: string): void {
  document.body.classList.add('blocked');
  post({
    v: 1,
    type: 'error',
    ...(id === undefined ? {} : { id }),
    code: 'audio_blocked',
    message: 'Click the player to start audio',
  });
}
/** Audio runs and nothing is waiting to play: takes the start button down here and in the app. */
function clearBlocked(): void {
  if (pending || !document.body.classList.contains('blocked')) return;
  document.body.classList.remove('blocked');
  post({ v: 1, type: 'ready' });
}
async function withAudio(msg: Pending): Promise<boolean> {
  if (await startAudio()) return true;
  pending = msg;
  showBlocked(msg.id);
  return false;
}
async function evaluate(msg: Extract<ParentToPlayer, { type: 'evaluate' }>): Promise<void> {
  cancelPreview();
  if (!(await withAudio(msg))) return;
  lastEvalError = null;
  lastWidgets = [];
  beforeEvaluate();
  const previous = new WeakSet<object>(
    drawer.visibleHaps.filter((hap): hap is object => typeof hap === 'object' && hap !== null),
  );
  const from = msg.from ?? 0;
  const starting = !isStarted(repl.scheduler);
  if (starting) {
    startFrom(repl.scheduler, from);
    setLoop(msg.loop ?? null);
  }
  clearUntilWatch();
  setUntil(msg.until ?? null);
  await repl.evaluate(msg.code);
  if (lastEvalError) {
    // A failed Resume leaves the track paused: no visual may run on with the scheduler stopped.
    if (paused) freezeVisuals();
    post({ v: 1, type: 'error', id: msg.id, code: 'eval', message: errorMessage(lastEvalError) });
    return;
  }
  const { visual, sliders } = afterEvaluate(lastWidgets);
  // A failed evaluation keeps the old pattern (and its id) playing; only success switches.
  highlightId = msg.id;
  lastHighlight = '';
  staleHaps = previous;
  post({ v: 1, type: 'sliders', id: msg.id, sliders });
  paused = false;
  post({ v: 1, type: 'playing', id: msg.id, visual });
  if (starting && from > 0) void afterJump();
  // The scheduler re-anchors on its next tick after a start or tempo change (#119).
  setTimeout(postClock, CLOCK_FIRST_MS);
  armUntil(msg.id);
}

/** How often a pending `until` stop is checked, and how far ahead its exact timer is set (#219). */
const UNTIL_CHECK_MS = 50;
let untilWatch: ReturnType<typeof setInterval> | null = null;
let untilTimer: ReturnType<typeof setTimeout> | null = null;
function clearUntilWatch(): void {
  if (untilWatch !== null) clearInterval(untilWatch);
  if (untilTimer !== null) clearTimeout(untilTimer);
  untilWatch = null;
  untilTimer = null;
}
/**
 * Stops evaluation `id` when the clock is heard reaching `until` (#219), answering `stopped` with its
 * id. Nothing at or after `until` was scheduled (`bounded`), so earlier notes may ring out.
 */
function armUntil(id: string): void {
  clearUntilWatch();
  if (getUntil() === null) return;
  const check = () => {
    const end = getUntil();
    if (end === null || highlightId !== id || paused || !isStarted(repl.scheduler)) {
      clearUntilWatch();
      return;
    }
    const clock = trackClock(repl.scheduler, ctx);
    if (!clock) return;
    const endsAt = clock.at + ((end - clock.cycle) / clock.cps) * 1000;
    const delay = endsAt - (performance.timeOrigin + performance.now());
    if (delay > UNTIL_CHECK_MS * 2) return;
    clearUntilWatch();
    untilTimer = setTimeout(
      () => {
        untilTimer = null;
        if (highlightId === id && getUntil() === end) stopAll(id);
      },
      Math.max(0, delay),
    );
  };
  untilWatch = setInterval(check, UNTIL_CHECK_MS);
  check();
}

/** Create's track is paused (#173): the scheduler is stopped, and the last frame and marks stay. */
let paused = false;
let jump = 0;
/** Once the scheduler has ticked at its new position: refills the visuals and reports the clock. */
async function afterJump(): Promise<void> {
  const mine = ++jump;
  for (let i = 0; i < 50 && !hasTicked(repl.scheduler); i++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  if (mine !== jump || !isStarted(repl.scheduler)) return;
  drawer.visibleHaps = [];
  drawer.lastFrame = null;
  drawer.invalidate(repl.scheduler);
  redrawVisuals();
  postClock();
}
function seek(cycle: number, range: LoopRange | null): void {
  // Only Create's player ever has an evaluation, so preview-only players ignore this.
  if (highlightId === null || !isStarted(repl.scheduler)) return;
  if (!seekTo(repl.scheduler, cycle)) {
    console.warn('Seek unavailable');
    return;
  }
  setLoop(range);
  void afterJump();
}
/**
 * Changes the loop without losing the place: the clock moves only if the song's place needs it to.
 * With `until` (#219), also sets or clears where playback stops; the same loop then stays as it is, so
 * the clock (which `until` counts in) doesn't move.
 */
function changeLoop(range: LoopRange | null, until?: number | null): void {
  if (highlightId === null || !isStarted(repl.scheduler)) return;
  if (until !== undefined) {
    setUntil(until);
    armUntil(highlightId);
    const current = getLoop();
    if (current?.start === range?.start && current?.end === range?.end) return;
  }
  const clock = heldCycle(repl.scheduler);
  if (clock === null) {
    console.warn('Seek unavailable');
    return;
  }
  const place = songCycle(clock, getLoop());
  const target = range && !inLoop(place, range) ? range.start : place;
  setLoop(range);
  if (target !== clock) seekTo(repl.scheduler, target);
  void afterJump();
}
function pause(): void {
  if (highlightId === null || !isStarted(repl.scheduler)) return;
  const cycle = heldCycle(repl.scheduler);
  if (cycle === null) {
    console.warn('Seek unavailable');
    stopAll();
    return;
  }
  jump++;
  paused = true;
  clearUntilWatch();
  repl.stop();
  freezeVisuals();
  post({ v: 1, type: 'paused', id: highlightId, cycle: songCycle(cycle, getLoop()) });
}
/** Stops everything. `id`: the evaluation that ended itself at `until` (#219), named in `stopped`. */
function stopAll(id?: string): void {
  fixedGeneration++;
  jump++;
  paused = false;
  setLoop(null);
  setUntil(null);
  clearUntilWatch();
  pending = null;
  waitingMetronome = null;
  endNotes();
  metronome.stop();
  cancelPreview();
  document.body.classList.remove('blocked');
  repl.stop();
  clearVisuals();
  clearHighlights();
  post({ v: 1, type: 'stopped', ...(id ? { id } : {}) });
}

/** Where the playing track is, for Create's position (#173) and Keys' clip alignment (#119). Only Create's player evaluates. */
const CLOCK_FIRST_MS = 250;
const CLOCK_EVERY_MS = 2_000;
function postClock(): void {
  if (highlightId === null) return;
  const clock = trackClock(repl.scheduler, ctx);
  if (clock) post({ v: 1, type: 'clock', id: highlightId, ...clock });
}
setInterval(postClock, CLOCK_EVERY_MS);
function findCatalogEntry(group: GroupId, name: string): CatalogEntry | null {
  const found = catalog.find((candidate) => candidate.id === group);
  return found?.status === 'ok'
    ? (found.entries.find((entry) => entry.name === name) ?? null)
    : null;
}
function firstSampleUrl(registration: SoundRegistration | undefined): string | null {
  const samples = registration?.data?.samples;
  if (Array.isArray(samples)) return samples[0] ?? null;
  if (samples && typeof samples === 'object') return Object.values(samples)[0]?.[0] ?? null;
  const tables = registration?.data?.tables;
  if (Array.isArray(tables)) return tables[0] ?? null;
  return null;
}
async function preload(group: GroupId, entry: CatalogEntry): Promise<void> {
  if (group === 'synths' || group === 'zzfx') return;
  if (group === 'gm') {
    const font = soundEntries()[entry.name]?.data?.fonts?.[0];
    if (!font) throw new Error('soundfont missing');
    await getFontBufferSource(font, { note: 'c3' }, ctx);
    return;
  }
  const key = (entry.drums ? `${entry.name}_${entry.drums[0]}` : entry.name).toLowerCase();
  const url = firstSampleUrl(soundEntries()[key]);
  if (!url) throw new Error('sample missing');
  await webaudio.loadBuffer(url, ctx, key, 0);
}
/** Loads one pitched or preview catalog sound, within 10 s. Rejects when it can't. */
function preloadWithin(group: GroupId, entry: CatalogEntry): Promise<void> {
  return Promise.race([
    preload(group, entry),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 10_000)),
  ]);
}
/**
 * Plays fixed code the player wrote itself (a preview phrase or a Keys take) for `durationMs`, then
 * stops. `label` names the kind in the safe console lines.
 */
async function playFixed(
  msg: Extract<ParentToPlayer, { type: 'preview' | 'take' }>,
  entry: CatalogEntry | null,
  code: () => string,
  /** Stop after this long, or null to play until `stop` or another sound (a looping clip, #119). */
  durationMs: number | null,
  label: 'Sound preview' | 'Keys take',
): Promise<void> {
  const generation = ++fixedGeneration;
  cancelPreview();
  // One sound at a time: a preview or a take also ends notes held on Keys (#100).
  endNotes();
  repl.stop();
  // An audition's stop point (#219) is not this sound's.
  setUntil(null);
  clearUntilWatch();
  clearVisuals();
  clearHighlights();
  if (!entry) {
    console.warn(`${label} rejected`, { group: msg.group, name: msg.name });
    post({ v: 1, type: 'error', id: msg.id, code: 'unknown_sound', message: 'Unknown sound' });
    return;
  }
  if (!(await withAudio(msg))) return;
  try {
    await preloadWithin(msg.group, entry);
  } catch {
    console.warn(`${label} preload failed`, { group: msg.group, name: msg.name });
    post({
      v: 1,
      type: 'error',
      id: msg.id,
      code: 'sound_unavailable',
      message: 'Sound unavailable',
    });
    return;
  }
  lastEvalError = null;
  await repl.evaluate(code());
  if (lastEvalError) {
    console.warn(`${label} evaluation failed`, { group: msg.group, name: msg.name });
    post({
      v: 1,
      type: 'error',
      id: msg.id,
      code: label === 'Keys take' ? 'internal' : 'sound_unavailable',
      message: label === 'Keys take' ? 'Couldn’t play this take' : 'Sound unavailable',
    });
    return;
  }
  if (label === 'Keys take') {
    // When the first step is heard, for the clip editor's playhead (#119). The scheduler starts
    // cycle 0 on its first tick; reading it then gives the exact time, or null if it can't.
    const started = await takeStartedAt();
    // A `stop` or another sound while waiting supersedes this one: no reply, and no stop timer that
    // could cut the newer sound short.
    if (generation !== fixedGeneration) return;
    post({ v: 1, type: 'playing', id: msg.id, ...started });
  } else {
    post({ v: 1, type: 'playing', id: msg.id });
  }
  if (durationMs === null) return;
  previewTimer = setTimeout(() => {
    previewTimer = null;
    repl.stop();
    post({ v: 1, type: 'stopped', id: msg.id });
  }, durationMs);
}
/** Bumped by each preview or take and by `stop`, so a superseded one stops replying (#119). */
let fixedGeneration = 0;
/** Epoch ms when the just-started take's cycle 0 is heard, as `{ at }`, or `{}` if unknown. */
async function takeStartedAt(): Promise<{ at?: number }> {
  for (let i = 0; i < 20; i++) {
    const clock = trackClock(repl.scheduler, ctx);
    if (clock) {
      const at = clock.at - (clock.cycle / clock.cps) * 1000;
      return Number.isFinite(at) && at > 0 ? { at } : {};
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return {};
}
async function preview(msg: Extract<ParentToPlayer, { type: 'preview' }>): Promise<void> {
  const entry = findCatalogEntry(msg.group, msg.name);
  await playFixed(msg, entry, () => previewCode(msg.group, entry!), 2500, 'Sound preview');
}

/** A pitched catalog entry Keys may play, or null. Only names this player registered pass. */
function keysEntry(group: GroupId, name: string): CatalogEntry | null {
  return findCatalogEntry(group, name);
}
/**
 * Plays a Keys take or clip: the player writes its code from the validated numbers (#100). It starts at
 * step `from` and, with `loop`, repeats until `stop` or another sound (#119).
 */
async function take(msg: Extract<ParentToPlayer, { type: 'take' }>): Promise<void> {
  const entry = keysEntry(msg.group, msg.name);
  const shape: Take = {
    bars: msg.bars,
    grid: msg.grid,
    stepsPerBar: GRID_STEPS[msg.grid],
    steps: msg.steps,
  };
  const from = msg.from ?? 0;
  const code = () =>
    takePlaybackCode(
      shape,
      { sound: entry!.name, bpm: msg.bpm, root: msg.root, scale: msg.scale },
      from,
      !msg.loop,
    );
  const stepMs = barMs(msg.bpm) / GRID_STEPS[msg.grid];
  await playFixed(
    msg,
    entry,
    code,
    msg.loop ? null : (msg.steps.length - from) * stepMs + 500,
    'Keys take',
  );
}
/**
 * Loads a Keys sound so the first note doesn't wait. Answers `loaded` or `error`. Loading doesn't need
 * audio to be running, and a drawer left open loads with the page, before any click could allow audio:
 * so this only tries to start it, and the first note asks for a click if the browser still refuses.
 */
async function keysLoad(msg: Extract<ParentToPlayer, { type: 'keys-load' }>): Promise<void> {
  const entry = keysEntry(msg.group, msg.name);
  if (!entry) {
    console.warn('Keys sound rejected', { group: msg.group });
    post({ v: 1, type: 'error', id: msg.id, code: 'unknown_sound', message: 'Unknown sound' });
    return;
  }
  void startAudio().catch(() => undefined);
  try {
    await preloadWithin(msg.group, entry);
  } catch {
    console.warn('Keys sound preload failed', { group: msg.group, name: msg.name });
    post({
      v: 1,
      type: 'error',
      id: msg.id,
      code: 'sound_unavailable',
      message: 'Sound unavailable',
    });
    return;
  }
  post({ v: 1, type: 'loaded', id: msg.id });
}
/** Starts a held note, starting audio first when needed (the first note after a page load). */
function keyOn(msg: Extract<ParentToPlayer, { type: 'key-on' }>): void {
  const entry = keysEntry(msg.group, msg.name);
  if (!entry) {
    console.warn('Keys sound rejected', { group: msg.group });
    post({ v: 1, type: 'error', code: 'unknown_sound', message: 'Unknown sound' });
    return;
  }
  // jvbass is a finite Dirt sample, so sustain its stable tail only for live held notes. Key-up and
  // the normal 20-second lost-key safety cap still stop the source through KeysVoices.
  const loop =
    msg.group === 'dirt-samples' && msg.name === 'jvbass' ? JVBASS_SUSTAIN_LOOP : undefined;
  const play = () =>
    keys.on(msg.voice, entry.name, msg.midi, { loop }).catch(() => {
      console.warn('Keys note failed', { group: msg.group });
      return false;
    });
  if (audioStarted && ctx.state === 'running') {
    waitingNotes.delete(msg.voice);
    void play();
    return;
  }
  const waiting = { released: false };
  waitingNotes.set(msg.voice, waiting);
  void startAudio()
    .then(async (started) => {
      // Stopped, or the voice was pressed again, while waiting.
      if (waitingNotes.get(msg.voice) !== waiting) return;
      waitingNotes.delete(msg.voice);
      if (!started) {
        showBlocked();
        return;
      }
      clearBlocked();
      const playing = play();
      // Released while waiting: it sounds only as a short note.
      if (waiting.released) keys.off(msg.voice);
      await playing;
    })
    .catch(() => console.warn('Keys note failed', { group: msg.group }));
}

document.getElementById('start')?.addEventListener('click', () => {
  document.body.classList.remove('blocked');
  const next = pending;
  pending = null;
  if (!next) {
    // A Keys note was blocked. It isn't replayed: this click only starts audio for the next one.
    void startAudio()
      .then((started) => {
        if (started) post({ v: 1, type: 'ready' });
        else showBlocked();
      })
      .catch(() => post({ v: 1, type: 'error', code: 'internal', message: 'Player error' }));
    return;
  }
  void run(next).catch(() =>
    post({ v: 1, type: 'error', id: next.id, code: 'internal', message: 'Player error' }),
  );
});
function run(msg: Pending | Extract<ParentToPlayer, { type: 'keys-load' }>): Promise<void> {
  switch (msg.type) {
    case 'evaluate':
      return evaluate(msg);
    case 'preview':
      return preview(msg);
    case 'take':
      return take(msg);
    case 'keys-load':
      return keysLoad(msg);
  }
}
window.addEventListener('message', (event) => {
  const msg = readFromParent(event, window.parent);
  if (!msg) return;
  if (msg.type === 'slider') {
    setSlider(msg.sliderId, msg.value);
    return;
  }
  if (msg.type === 'seek') {
    seek(msg.cycle, msg.loop);
    return;
  }
  if (msg.type === 'loop') {
    changeLoop(msg.loop, msg.until);
    return;
  }
  if (msg.type === 'pause') {
    pause();
    return;
  }
  if (msg.type === 'key-on') {
    keyOn(msg);
    return;
  }
  if (msg.type === 'key-off') {
    const waiting = waitingNotes.get(msg.voice);
    if (waiting) waiting.released = true;
    else keys.off(msg.voice);
    return;
  }
  if (msg.type === 'metronome') {
    if (ctx.state === 'running') {
      startMetronome(msg);
      return;
    }
    waitingMetronome = msg;
    void startAudio().catch(() => console.warn('Keys metronome rejected'));
    return;
  }
  if (msg.type === 'metronome-off') {
    waitingMetronome = null;
    metronome.stop();
    return;
  }
  if (msg.type === 'stop') {
    stopAll();
    return;
  }
  void run(msg).catch(() =>
    post({ v: 1, type: 'error', id: msg.id, code: 'internal', message: 'Player error' }),
  );
});
void (async () => {
  await core.evalScope(core, mini, tonal, webaudio, setupVisuals());
  try {
    catalog = await loadSounds();
  } catch {
    console.warn('Sound catalog initialization failed');
    catalog = fallbackCatalog();
  }
  post({ v: 1, type: 'catalog', groups: catalog });
  post({ v: 1, type: 'ready' });
})().catch(() =>
  post({ v: 1, type: 'error', code: 'internal', message: 'Player initialization failed' }),
);
