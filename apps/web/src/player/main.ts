// The sandboxed player. Runs in <iframe sandbox="allow-scripts"> (opaque origin, no access to the app),
// evaluates pattern code it receives through the typed protocol, and plays it. See player-sandbox.md.
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import * as tonal from '@strudel/tonal';
import { transpiler } from '@strudel/transpiler';
import * as webaudio from '@strudel/webaudio';
import {
  readFromParent,
  truncate,
  type ParentToPlayer,
  type PlayerToParent,
} from '../protocol/player';
import { SAMPLE_HOSTS } from '../csp';

const [GITHUB_RAW] = SAMPLE_HOSTS;
const DIRT_SAMPLES = 'github:tidalcycles/dirt-samples';
const DRUM_MACHINES = `${GITHUB_RAW}/felixroos/dough-samples/main/tidal-drum-machines.json`;
/** pattern-gen's drum names, all taken from one kit so generated drums sound consistent. */
const KIT = 'RolandTR909';
const KIT_SOUNDS = ['bd', 'sd', 'hh', 'oh', 'cp', 'lt', 'cr', 'rd'] as const;

const post = (msg: PlayerToParent) => window.parent.postMessage(msg, '*');
const message = (e: unknown) => truncate(e instanceof Error ? e.message : String(e));

async function loadSounds() {
  webaudio.registerSynthSounds();
  try {
    await webaudio.samples(DIRT_SAMPLES);
    const res = await fetch(DRUM_MACHINES);
    const machines = (await res.json()) as Record<string, string[] | string>;
    const kit: Record<string, string[]> = {};
    for (const name of KIT_SOUNDS) {
      const files = machines[`${KIT}_${name}`];
      if (Array.isArray(files)) kit[name] = files;
    }
    await webaudio.samples(kit, String(machines._base ?? ''));
  } catch {
    // Without sample maps, synth sounds still play; drum lines are silent.
  }
}

let lastEvalError: unknown = null;
const repl = webaudio.webaudioRepl({
  transpiler,
  onEvalError: (err: unknown) => {
    lastEvalError = err;
  },
});
const ctx = webaudio.getAudioContext();
let audioReady: Promise<void> | null = null;
let pending: Extract<ParentToPlayer, { type: 'evaluate' }> | null = null;

/** Tries to start audio. Resolves true once the AudioContext is running. */
async function startAudio(): Promise<boolean> {
  void ctx.resume().catch(() => undefined);
  for (let i = 0; i < 10 && ctx.state !== 'running'; i++) {
    await new Promise((r) => setTimeout(r, 30));
  }
  if (ctx.state !== 'running') return false;
  audioReady ??= webaudio.initAudio();
  await audioReady;
  return true;
}

async function evaluate(msg: Extract<ParentToPlayer, { type: 'evaluate' }>) {
  if (!(await startAudio())) {
    // The browser didn't count the parent's click for this frame: ask for a click in here.
    pending = msg;
    document.body.classList.add('blocked');
    post({
      v: 1,
      type: 'error',
      id: msg.id,
      code: 'audio_blocked',
      message: 'Click the player to start audio',
    });
    return;
  }
  lastEvalError = null;
  await repl.evaluate(msg.code);
  if (lastEvalError) {
    post({ v: 1, type: 'error', id: msg.id, code: 'eval', message: message(lastEvalError) });
  } else {
    post({ v: 1, type: 'playing', id: msg.id });
  }
}

document.getElementById('start')?.addEventListener('click', () => {
  document.body.classList.remove('blocked');
  const next = pending;
  pending = null;
  if (next)
    void evaluate(next).catch((e) =>
      post({ v: 1, type: 'error', code: 'internal', message: message(e) }),
    );
});

window.addEventListener('message', (event) => {
  const msg = readFromParent(event, window.parent);
  if (!msg) return;
  if (msg.type === 'stop') {
    pending = null;
    document.body.classList.remove('blocked');
    repl.stop();
    post({ v: 1, type: 'stopped' });
    return;
  }
  void evaluate(msg).catch((e) =>
    post({ v: 1, type: 'error', id: msg.id, code: 'internal', message: message(e) }),
  );
});

void (async () => {
  // Keep this scope in step with the headless evaluator (@streusel/pattern-gen/headless).
  await core.evalScope(core, mini, tonal, webaudio);
  await loadSounds();
  post({ v: 1, type: 'ready' });
})().catch((e) => post({ v: 1, type: 'error', code: 'internal', message: message(e) }));
