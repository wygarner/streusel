import type { Page, Route } from '@playwright/test';

// Offline stand-ins for every pinned sound source, so e2e never depends on GitHub (task brief:
// strudel-sound-parity § Tests). Maps are trimmed to a few names in the upstream shapes; every audio
// file is the same generated test tone, built here at run time, so no audio is committed.

/** A 50 ms, 8 kHz, 16-bit mono sine tone as a WAV file. */
export function toneWav(): Buffer {
  const rate = 8000;
  const samples = 400;
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 8000), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // fmt chunk size
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28); // byte rate
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** A one-zone soundfont preset in webaudiofontdata's `.js` format, wrapping the test tone. */
export function soundfontJs(): string {
  const zone = {
    midi: 0,
    originalPitch: 6900,
    keyRangeLow: 0,
    keyRangeHigh: 127,
    loopStart: 0,
    loopEnd: 0,
    coarseTune: 0,
    fineTune: 0,
    sampleRate: 8000,
    ahdsr: false,
    file: toneWav().toString('base64'),
  };
  return `var _tone_fixture={zones:[${JSON.stringify(zone)}]};`;
}

export const KIT_SOUNDS = ['bd', 'sd', 'hh', 'oh', 'cp', 'lt', 'cr', 'rd'] as const;
const BRANCH = 'https://example.invalid/branch/';

/** Group id → [URL glob for its map, the fixture map]. */
export const SOUND_MAPS = {
  'dirt-samples': [
    '**/tidalcycles/dirt-samples/**/strudel.json',
    // `bd` is also a TR-909 kit name: it must end up listed under drum machines only.
    {
      _base: BRANCH,
      casio: ['casio/high.wav', 'casio/low.wav', 'casio/noise.wav'],
      jvbass: ['jvbass/000_01.wav', 'jvbass/001_02.wav', 'jvbass/002_03.wav'],
      bd: ['bd.wav'],
    },
  ],
  'drum-machines': [
    '**/felixroos/dough-samples/**/tidal-drum-machines.json',
    {
      _base: BRANCH,
      ...Object.fromEntries(KIT_SOUNDS.map((d) => [`RolandTR909_${d}`, [`909/${d}.wav`]])),
      ...Object.fromEntries(
        ['bd', 'sd', 'hh', 'oh'].map((d) => [`RolandTR808_${d}`, [`808/${d}.wav`]]),
      ),
    },
  ],
  piano: [
    '**/felixroos/dough-samples/**/piano.json',
    { _base: BRANCH, piano: { a0: ['piano/A0v8.mp3'], c4: ['piano/C4v8.mp3'] } },
  ],
  vcsl: [
    '**/felixroos/dough-samples/**/vcsl.json',
    { _base: BRANCH, glockenspiel: { c5: ['vcsl/glock_c5.wav'] } },
  ],
  mridangam: [
    '**/felixroos/dough-samples/**/mridangam.json',
    { _base: BRANCH, mridangam_ta: ['mrid/ta.wav'] },
  ],
  'uzu-drumkit': [
    '**/tidalcycles/uzu-drumkit/**/strudel.json',
    { _base: BRANCH, tom: ['uzu/tom.wav'] },
  ],
  'uzu-wavetables': [
    '**/tidalcycles/uzu-wavetables/**/strudel.json',
    { _base: BRANCH, wt_digital: ['wt/digital.wav'] },
  ],
} as const;

export type MapGroup = keyof typeof SOUND_MAPS;

/**
 * Serves every pinned sound URL from the fixtures. Map groups in `abort` fail at the network; audio
 * files whose URL contains one of `missing` answer 404. `requested` collects every URL asked for.
 */
export async function routeSounds(
  page: Page,
  { abort = [], missing = [] }: { abort?: MapGroup[]; missing?: string[] } = {},
): Promise<string[]> {
  const requested: string[] = [];
  const tone = toneWav();
  const font = soundfontJs();
  await page.route('https://raw.githubusercontent.com/**', (route: Route) => {
    const url = route.request().url();
    requested.push(url);
    if (missing.some((part) => url.includes(part))) return route.fulfill({ status: 404 });
    if (url.includes('/felixroos/webaudiofontdata/') && url.endsWith('.js')) {
      return route.fulfill({ contentType: 'text/javascript', body: font });
    }
    if (/\.(wav|mp3|ogg)$/.test(url))
      return route.fulfill({ contentType: 'audio/wav', body: tone });
    return route.fulfill({ status: 404 }); // never the real network
  });
  // Registered after the catch-all, so these take precedence for the map URLs.
  for (const [group, [glob, map]] of Object.entries(SOUND_MAPS) as [
    MapGroup,
    (typeof SOUND_MAPS)[MapGroup],
  ][]) {
    await page.route(`https://raw.githubusercontent.com/${glob}`, (route) => {
      requested.push(route.request().url());
      return abort.includes(group) ? route.abort() : route.fulfill({ json: map });
    });
  }
  return requested;
}
