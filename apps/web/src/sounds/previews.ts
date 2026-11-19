import { SoundName, type CatalogEntry, type GroupId } from '../protocol/player';

const PREFERRED_DRUMS = ['bd', 'sd', 'hh', 'oh', 'cp'] as const;

export type PreviewTemplate = 'pitched' | 'bank' | 'one-shot';

export function previewTemplate(group: GroupId, entry: CatalogEntry): PreviewTemplate {
  switch (group) {
    case 'synths':
    case 'zzfx':
    case 'piano':
    case 'vcsl':
    case 'uzu-wavetables':
    case 'gm':
      return 'pitched';
    case 'drum-machines':
      return entry.drums ? 'bank' : 'one-shot';
    case 'dirt-samples':
    case 'uzu-drumkit':
    case 'mridangam':
      return 'one-shot';
  }
}

export function previewCode(group: GroupId, entry: CatalogEntry): string {
  const name = SoundName.parse(entry.name);
  const literal = JSON.stringify(name);
  const template = previewTemplate(group, entry);
  if (template === 'pitched') return `setcps(0.5); note("c3 e3 g3 c4").s(${literal})`;
  if (template === 'bank') {
    const available = new Set(entry.drums);
    const drums = PREFERRED_DRUMS.filter((drum) => available.has(drum)).slice(0, 4);
    if (drums.length === 0) throw new Error('Drum bank has no previewable sounds');
    return `setcps(0.5); s(${JSON.stringify(drums.join(' '))}).bank(${literal})`;
  }
  return `setcps(0.5); s(${literal})`;
}
