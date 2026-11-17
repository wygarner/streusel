/** Bytes needed to recognise every supported format. */
export const SNIFF_BYTES = 12;

export type AudioFormat = 'wav' | 'mp3' | 'flac' | 'ogg';

/** Detects the audio container from magic bytes. Never trust the filename or client MIME type. */
export function detectFormat(head: Buffer): AudioFormat | null {
  const ascii = (start: number, end: number) => head.subarray(start, end).toString('latin1');
  if (head.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return 'wav';
  if (head.length >= 4 && ascii(0, 4) === 'fLaC') return 'flac';
  if (head.length >= 4 && ascii(0, 4) === 'OggS') return 'ogg';
  if (head.length >= 3 && ascii(0, 3) === 'ID3') return 'mp3';
  // MPEG audio frame sync: 11 set bits, and a layer that isn't the reserved value.
  if (
    head.length >= 2 &&
    head[0] === 0xff &&
    (head[1]! & 0xe0) === 0xe0 &&
    (head[1]! & 0x06) !== 0
  ) {
    return 'mp3';
  }
  return null;
}
