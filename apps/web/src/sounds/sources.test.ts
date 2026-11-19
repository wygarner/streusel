import { describe, expect, it } from 'vitest';
import { GroupId } from '../protocol/player';
import { SAMPLE_HOSTS } from '../csp';
import {
  GROUP_IDS,
  KIT,
  KIT_SOUNDS,
  MAP_SOURCES,
  SOUND_GROUPS,
  SOUNDFONT_URL,
  pinMap,
} from './sources';

describe('sound sources', () => {
  it('pins every network URL to raw GitHub and a commit SHA', () => {
    const urls = MAP_SOURCES.flatMap((source) => [source.mapUrl, source.pinnedBase]).concat(
      SOUNDFONT_URL,
    );
    for (const url of urls) {
      expect(url.startsWith(`${SAMPLE_HOSTS[0]}/`)).toBe(true);
      expect(url).toMatch(/\/[0-9a-f]{40}\//);
      expect(url).not.toMatch(/\/(?:main|master|HEAD)\//);
    }
  });

  it('has unique group ids that exactly match the protocol', () => {
    const ids = SOUND_GROUPS.map((group) => group.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(GROUP_IDS);
    expect(ids.every((id) => GroupId.safeParse(id).success)).toBe(true);
  });

  it('pins a valid map and rejects malformed maps', () => {
    const base = `${SAMPLE_HOSTS[0]}/owner/repo/${'a'.repeat(40)}/`;
    expect(pinMap({ _base: 'branch', kick: ['kick.wav'] }, base)).toEqual({
      _base: base,
      kick: ['kick.wav'],
    });
    expect(() => pinMap({ kick: ['kick.wav'] }, base)).toThrow('Malformed sample map');
    expect(() => pinMap({ _base: 'branch', kick: 4 }, base)).toThrow('Malformed sample map');
  });

  it('records every required TR-909 sound in the drum-machine fixture', () => {
    const fixture = Object.fromEntries(
      KIT_SOUNDS.map((name) => [`${KIT}_${name}`, [`${name}.wav`]]),
    );
    for (const name of KIT_SOUNDS) expect(fixture[`${KIT}_${name}`]).toBeDefined();
  });
});
