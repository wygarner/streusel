import { z } from 'zod';

export const GROUP_IDS = [
  'synths',
  'zzfx',
  'drum-machines',
  'piano',
  'vcsl',
  'uzu-drumkit',
  'uzu-wavetables',
  'mridangam',
  'dirt-samples',
  'gm',
] as const;

export type SoundGroupId = (typeof GROUP_IDS)[number];

export interface SoundCredit {
  name: string;
  repoUrl: string;
  sha: string;
  license: string;
  attribution?: string;
}

export const SOUND_GROUPS: readonly {
  id: SoundGroupId;
  label: string;
  credit: SoundCredit;
}[] = [
  {
    id: 'synths',
    label: 'Synths',
    credit: {
      name: 'Strudel synths',
      repoUrl: 'https://codeberg.org/uzu/strudel',
      sha: '1.3.0',
      license: 'AGPL-3.0-or-later',
    },
  },
  {
    id: 'zzfx',
    label: 'ZZFX',
    credit: {
      name: 'Strudel ZZFX synths',
      repoUrl: 'https://codeberg.org/uzu/strudel',
      sha: '1.3.0',
      license: 'AGPL-3.0-or-later',
    },
  },
  {
    id: 'drum-machines',
    label: 'Drum machines',
    credit: {
      name: 'tidal-drum-machines',
      repoUrl: 'https://github.com/ritchse/tidal-drum-machines',
      sha: '6577395a4d05031728ced2ec3e5637fa89d8be48',
      license: 'none declared',
    },
  },
  {
    id: 'piano',
    label: 'Piano',
    credit: {
      name: 'Salamander Grand Piano V3',
      repoUrl: 'https://archive.org/details/SalamanderGrandPianoV3',
      sha: '9eacfc86ec4393e68a463ff52b01c19cfaa77f38',
      license: 'CC BY 3.0',
      attribution: 'Alexander Holm',
    },
  },
  {
    id: 'vcsl',
    label: 'VCSL',
    credit: {
      name: 'Versilian Community Sample Library',
      repoUrl: 'https://github.com/sgossner/VCSL',
      sha: 'c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e',
      license: 'CC0-1.0',
    },
  },
  {
    id: 'uzu-drumkit',
    label: 'Uzu drumkit',
    credit: {
      name: 'uzu-drumkit',
      repoUrl: 'https://github.com/tidalcycles/uzu-drumkit',
      sha: '2f3e05c70ab4d73ad053a1467adec89bd27377a0',
      license: 'Unlicense',
    },
  },
  {
    id: 'uzu-wavetables',
    label: 'Uzu wavetables',
    credit: {
      name: 'uzu-wavetables',
      repoUrl: 'https://github.com/tidalcycles/uzu-wavetables',
      sha: '3432ce3f35746356728f9bea3fea4b76624f98cd',
      license: 'none declared',
    },
  },
  {
    id: 'mridangam',
    label: 'Mridangam',
    credit: {
      name: 'mrid',
      repoUrl: 'https://github.com/yaxu/mrid',
      sha: '5ba409cabb2893e6e8a52a15a2812c35585cdadb',
      license: 'CC BY-SA 4.0',
      attribution: 'Arthur Carabott (2022); performed by Harishankar V Menon',
    },
  },
  {
    id: 'dirt-samples',
    label: 'Dirt samples',
    credit: {
      name: 'Dirt-Samples',
      repoUrl: 'https://github.com/tidalcycles/Dirt-Samples',
      sha: 'e6f801712fe7f4753ebedc04afa544e34c2f9501',
      license: 'none declared',
    },
  },
  {
    id: 'gm',
    label: 'General MIDI',
    credit: {
      name: 'webaudiofontdata',
      repoUrl: 'https://github.com/felixroos/webaudiofontdata',
      sha: '23ca907d4370a04fd89ca483a92915e4d6159ab9',
      license: 'MIT',
    },
  },
] as const;

const RAW = 'https://raw.githubusercontent.com';
const DOUGH_SHA = '9eacfc86ec4393e68a463ff52b01c19cfaa77f38';

export interface MapSource {
  group: Exclude<SoundGroupId, 'synths' | 'zzfx' | 'gm'>;
  mapUrl: string;
  pinnedBase: string;
}

export const MAP_SOURCES: readonly MapSource[] = [
  {
    group: 'dirt-samples',
    mapUrl: `${RAW}/tidalcycles/dirt-samples/e6f801712fe7f4753ebedc04afa544e34c2f9501/strudel.json`,
    pinnedBase: `${RAW}/tidalcycles/dirt-samples/e6f801712fe7f4753ebedc04afa544e34c2f9501/`,
  },
  {
    group: 'drum-machines',
    mapUrl: `${RAW}/felixroos/dough-samples/${DOUGH_SHA}/tidal-drum-machines.json`,
    pinnedBase: `${RAW}/ritchse/tidal-drum-machines/6577395a4d05031728ced2ec3e5637fa89d8be48/machines/`,
  },
  {
    group: 'piano',
    mapUrl: `${RAW}/felixroos/dough-samples/${DOUGH_SHA}/piano.json`,
    pinnedBase: `${RAW}/felixroos/dough-samples/${DOUGH_SHA}/piano/`,
  },
  {
    group: 'vcsl',
    mapUrl: `${RAW}/felixroos/dough-samples/${DOUGH_SHA}/vcsl.json`,
    pinnedBase: `${RAW}/sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/`,
  },
  {
    group: 'mridangam',
    mapUrl: `${RAW}/felixroos/dough-samples/${DOUGH_SHA}/mridangam.json`,
    pinnedBase: `${RAW}/yaxu/mrid/5ba409cabb2893e6e8a52a15a2812c35585cdadb/`,
  },
  {
    group: 'uzu-drumkit',
    mapUrl: `${RAW}/tidalcycles/uzu-drumkit/2f3e05c70ab4d73ad053a1467adec89bd27377a0/strudel.json`,
    pinnedBase: `${RAW}/tidalcycles/uzu-drumkit/2f3e05c70ab4d73ad053a1467adec89bd27377a0/`,
  },
  {
    group: 'uzu-wavetables',
    mapUrl: `${RAW}/tidalcycles/uzu-wavetables/3432ce3f35746356728f9bea3fea4b76624f98cd/strudel.json`,
    pinnedBase: `${RAW}/tidalcycles/uzu-wavetables/3432ce3f35746356728f9bea3fea4b76624f98cd/`,
  },
] as const;

export const SOUNDFONT_URL = `${RAW}/felixroos/webaudiofontdata/23ca907d4370a04fd89ca483a92915e4d6159ab9/sound`;
export const KIT = 'RolandTR909';
export const KIT_SOUNDS = ['bd', 'sd', 'hh', 'oh', 'cp', 'lt', 'cr', 'rd'] as const;

const sampleValue = z.union([
  z.string(),
  z.array(z.string()),
  z.record(z.string(), z.union([z.string(), z.array(z.string())])),
]);
const sampleMap = z.record(z.string(), sampleValue);
export type SampleMap = z.infer<typeof sampleMap> & { _base: string };

export function pinMap(input: unknown, pinnedBase: string): SampleMap {
  const parsed = sampleMap.safeParse(input);
  if (
    !parsed.success ||
    typeof parsed.data._base !== 'string' ||
    !pinnedBase.startsWith(`${RAW}/`)
  ) {
    throw new Error('Malformed sample map');
  }
  return { ...parsed.data, _base: pinnedBase } as SampleMap;
}

// Copied 2026-11-18 from uzu/strudel website/public/tidal-drum-machines-alias.json.
export { default as DRUM_MACHINE_ALIASES } from './drum-machine-aliases.json';
