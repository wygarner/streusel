// The sandboxed player. Runs in <iframe sandbox="allow-scripts"> (opaque origin, no app access).
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import * as tonal from '@strudel/tonal';
import { getFontBufferSource, registerSoundfonts, setSoundfontUrl } from '@strudel/soundfonts';
import { transpiler } from '@strudel/transpiler';
import * as webaudio from '@strudel/webaudio';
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
  setSlider,
  setupVisuals,
} from './visuals';
import { activeRanges, rangesKey } from './highlights';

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
let audioReady: Promise<void> | null = null;
let pending: Extract<ParentToPlayer, { type: 'evaluate' | 'preview' }> | null = null;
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
  return true;
}
async function withAudio(
  msg: Extract<ParentToPlayer, { type: 'evaluate' | 'preview' }>,
): Promise<boolean> {
  if (await startAudio()) return true;
  pending = msg;
  document.body.classList.add('blocked');
  post({
    v: 1,
    type: 'error',
    id: msg.id,
    code: 'audio_blocked',
    message: 'Click the player to start audio',
  });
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
  await repl.evaluate(msg.code);
  if (lastEvalError) {
    post({ v: 1, type: 'error', id: msg.id, code: 'eval', message: errorMessage(lastEvalError) });
    return;
  }
  const { visual, sliders } = afterEvaluate(lastWidgets);
  // A failed evaluation keeps the old pattern (and its id) playing; only success switches.
  highlightId = msg.id;
  lastHighlight = '';
  staleHaps = previous;
  post({ v: 1, type: 'sliders', id: msg.id, sliders });
  post({ v: 1, type: 'playing', id: msg.id, visual });
}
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
async function preview(msg: Extract<ParentToPlayer, { type: 'preview' }>): Promise<void> {
  cancelPreview();
  repl.stop();
  clearVisuals();
  clearHighlights();
  const entry = findCatalogEntry(msg.group, msg.name);
  if (!entry) {
    console.warn('Sound preview rejected', { group: msg.group, name: msg.name });
    post({ v: 1, type: 'error', id: msg.id, code: 'unknown_sound', message: 'Unknown sound' });
    return;
  }
  if (!(await withAudio(msg))) return;
  try {
    await Promise.race([
      preload(msg.group, entry),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 10_000)),
    ]);
  } catch {
    console.warn('Sound preview preload failed', { group: msg.group, name: msg.name });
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
  await repl.evaluate(previewCode(msg.group, entry));
  if (lastEvalError) {
    console.warn('Sound preview evaluation failed', { group: msg.group, name: msg.name });
    post({
      v: 1,
      type: 'error',
      id: msg.id,
      code: 'sound_unavailable',
      message: 'Sound unavailable',
    });
    return;
  }
  post({ v: 1, type: 'playing', id: msg.id });
  previewTimer = setTimeout(() => {
    previewTimer = null;
    repl.stop();
    post({ v: 1, type: 'stopped', id: msg.id });
  }, 2500);
}

document.getElementById('start')?.addEventListener('click', () => {
  document.body.classList.remove('blocked');
  const next = pending;
  pending = null;
  if (!next) return;
  const action = next.type === 'evaluate' ? evaluate(next) : preview(next);
  void action.catch(() =>
    post({ v: 1, type: 'error', id: next.id, code: 'internal', message: 'Player error' }),
  );
});
window.addEventListener('message', (event) => {
  const msg = readFromParent(event, window.parent);
  if (!msg) return;
  if (msg.type === 'slider') {
    setSlider(msg.sliderId, msg.value);
    return;
  }
  if (msg.type === 'stop') {
    pending = null;
    cancelPreview();
    document.body.classList.remove('blocked');
    repl.stop();
    clearVisuals();
    clearHighlights();
    post({ v: 1, type: 'stopped' });
    return;
  }
  const action = msg.type === 'evaluate' ? evaluate(msg) : preview(msg);
  void action.catch(() =>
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
