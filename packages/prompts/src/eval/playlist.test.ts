import { describe, expect, it } from 'vitest';
import { analyzePlaylist, playlistEditScope, playlistSteps, withEmptyLane } from './playlist.js';

const track = (clip = 'function kick() { return s("bd*4") }') => `
// MARK: PLAYLIST
const playlist = {
  section: "intro - drop -",
  kick: "x - [x x] x*2",
}
// MARK: LANES
const lanes = {
  kick: { color: "orange", clips: { x: kick } },
}
// MARK: CLIPS
${clip}
// MARK: ENGINE
stack(kick())
`;

describe('playlist eval parser (#221)', () => {
  it('uses the editor bar-token rules', () => {
    expect(playlistSteps('x - [x x] <a b> x*2')).toEqual(['x', '-', '[x x]', '<a b>', 'x*2']);
  });

  it('recognises one playlist, equal rows, mark order and function clips', () => {
    expect(analyzePlaylist(track())).toMatchObject({
      playlistCount: 1,
      marksInOrder: true,
      rowsEqual: true,
      sectionFirst: true,
      functionClips: true,
      bars: 4,
    });
  });

  it('rejects const clips, uneven rows, a late section row and several playlists', () => {
    expect(analyzePlaylist(track('const kick = s("bd*4")')).functionClips).toBe(false);
    expect(analyzePlaylist(track().replace('"x - [x x] x*2"', '"x -"')).rowsEqual).toBe(false);
    expect(
      analyzePlaylist(
        track()
          .replace('  section: "intro - drop -",\n  kick:', '  kick:')
          .replace('"x - [x x] x*2",', '"x - [x x] x*2",\n  section: "intro - drop -",'),
      ).sectionFirst,
    ).toBe(false);
    expect(
      analyzePlaylist(
        track().replace('// MARK: LANES', 'const second = { kick: "x - x -" }\n// MARK: LANES'),
      ).playlistCount,
    ).toBe(2);
  });

  it('adds a same-length empty lane and can compare an arrangement-only edit', () => {
    const added = withEmptyLane(track());
    expect(added).not.toBeNull();
    expect(added).toContain('evalEmptyLane: "- - - -"');
    expect(added).toContain('evalEmptyLane: { color: "silver", clips: {} }');
    expect(analyzePlaylist(added!).rowsEqual).toBe(true);
  });
});

describe('parity with the editor recognition rules (apps/web playlist-section.ts)', () => {
  const lanes = 'const lanes = {\n  kick: { color: "orange", clips: { x: kick } },\n}\n';

  it('does not count a chords object or an object with a non-lane key', () => {
    expect(analyzePlaylist(`const chords = { A: "C^7 Am7" }\n${lanes}`).playlistCount).toBe(0);
    expect(analyzePlaylist(`const p = { kick: "x x", hats: "x x" }\n${lanes}`).playlistCount).toBe(
      0,
    );
    expect(analyzePlaylist(`const p = { section: "a -" }\n${lanes}`).playlistCount).toBe(0);
  });

  it('needs a lanes table, and counts a template-string row like the editor does', () => {
    expect(analyzePlaylist('const p = { kick: "x x" }').playlistCount).toBe(0);
    const template = analyzePlaylist(`const p = { kick: \`x \${"-"} x\` }\n${lanes}`);
    expect(template.playlistCount).toBe(1);
  });
});

describe('check 28: the playlist edit scope (task brief E11)', () => {
  const arranged = track().replace('kick: "x - [x x] x*2"', 'kick: "x x [x x] x*2"');

  it('passes when only rows change', () => {
    expect(playlistEditScope(track(), arranged)).toEqual([]);
  });

  it('passes when the request adds a clip function and a clip-map entry', () => {
    const added = arranged
      .replace('clips: { x: kick }', 'clips: { x: kick, f: kickFill }')
      .replace('// MARK: ENGINE', 'function kickFill() { return s("bd*8") }\n// MARK: ENGINE');
    expect(playlistEditScope(track(), added)).toEqual([]);
  });

  it('names each region changed outside that allowance', () => {
    expect(playlistEditScope(track(), arranged.replace('s("bd*4")', 's("sd*4")'))).toEqual([
      'CLIPS',
    ]);
    expect(playlistEditScope(track(), arranged.replace('stack(kick())', 'kick()'))).toEqual([
      'ENGINE',
    ]);
    expect(playlistEditScope(track(), arranged.replace('"orange"', '"red"'))).toEqual(['LANES']);
    expect(
      playlistEditScope(track(), arranged.replace('clips: { x: kick }', 'clips: { y: kick }')),
    ).toEqual(['LANES']);
    expect(playlistEditScope(track(), `setcpm(30)\n${arranged}`)).toEqual(['header']);
    expect(
      playlistEditScope(track(), arranged.replace('// MARK: CLIPS', '// MARK: CLIPS\nconst x = 1')),
    ).toEqual(['CLIPS']);
  });
});
