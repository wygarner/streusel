import { Card } from '../components/ui/card';
import { PlayerFrame } from '../features/player/PlayerFrame';
import { usePlayer } from '../features/player/usePlayer';
import { SoundBrowser } from '../features/sounds/SoundBrowser';
import { SOUND_GROUPS } from '../sounds/sources';
import { useEffect, useRef } from 'react';
import { PageHeading } from './PageHeading';

export { copyText } from '../features/sounds/SoundBrowser';

/**
 * Browse, search, preview and copy every sound the player has registered (product doc:
 * strudel-sound-parity). Previews run in this page's own sandboxed player, which only ever receives
 * `preview` and `stop`, never code. The page makes no API calls and stores nothing.
 */
export function SoundsPage({ active }: { active: boolean }) {
  const player = usePlayer();
  const { frameRef, status, stop } = player;

  // Stop only on leaving (active → inactive), so no sound plays without its controls on screen.
  const wasActive = useRef(active);
  useEffect(() => {
    if (wasActive.current && !active) stop();
    wasActive.current = active;
  }, [active, stop]);

  return (
    <div hidden={!active} className="space-y-6">
      <PageHeading route="sounds" title="Sounds">
        Every sound the player can use. Preview one, then copy its name into a pattern.{' '}
        <a className="underline" href="#credits">
          Credits
        </a>
      </PageHeading>

      <Card aria-label="Sound list" className="space-y-4">
        <SoundBrowser player={player} />
        <PlayerFrame
          frameRef={frameRef}
          title="Sound preview player"
          blocked={status.kind === 'audio_blocked'}
        />
      </Card>
      <Card aria-labelledby="credits">
        <h2 id="credits" tabIndex={-1} className="mb-3 text-lg font-semibold">
          Credits
        </h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Your browser loads each collection from its authors’ own repository, pinned to one
          revision. Streusel doesn’t host or copy any of these sounds.
        </p>
        <ul className="space-y-2 text-sm">
          {SOUND_GROUPS.map(({ id, label, credit }) => (
            <li key={id}>
              <span className="font-medium">{label}:</span>{' '}
              <a className="underline break-all" href={credit.repoUrl} rel="noreferrer">
                {credit.name}
              </a>
              {', '}
              {credit.license === 'none declared' ? 'no license declared' : credit.license}
              {credit.attribution && `, by ${credit.attribution}`}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
