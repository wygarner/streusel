import { useEffect, useRef, useState } from 'react';
import { useTracks } from './features/tracks/useTracks';
import { removeRetired } from './lib/storage';
import { cn } from './lib/utils';
import { useConversion, type ConversionTimings } from './features/convert/useConversion';
import { PAGE_LABELS } from './features/nav/items';
import { MobileNav } from './features/nav/MobileNav';
import { SideNav } from './features/nav/SideNav';
import { redirect, ROUTE_PATHS, useRoute } from './lib/router';
import { CreatePage } from './pages/CreatePage';
import { ImportsPage } from './pages/ImportsPage';
import { LibraryPage } from './pages/LibraryPage';
import { SoundsPage } from './pages/SoundsPage';

export const STARTER_CODE = `setcps(120/60/4)

// Write your own pattern here, or convert audio on Imports.
stack(
  s("bd ~ sd ~"),
  s("hh*8"),
)
`;

export interface AppProps {
  sourceUrl: string;
  /** Tests shorten polling. */
  timings?: ConversionTimings;
}

/**
 * The app shell: side nav and its pages (product doc: side-navigation). Editor text, the current
 * track and the conversion live here, above the pages, so moving between pages keeps them, and a
 * conversion is still saved to Imports when it finishes while the user is elsewhere.
 */
export function App({ sourceUrl, timings }: AppProps) {
  const { route, known } = useRoute();
  const tracks = useTracks({ starterCode: STARTER_CODE });
  const conversion = useConversion({
    onSaved: tracks.importSaved,
    timings,
    enabled: route === 'imports',
  });
  // A browser-held AI key from before #57 is no longer used: don't leave it behind.
  useEffect(removeRetired, []);
  // Sounds loads its own player, so it mounts on the first visit only (Create's player isn't slowed
  // until then), then stays mounted and hidden like Create, keeping its loaded sounds.
  const [soundsVisited, setSoundsVisited] = useState(route === 'sounds');
  if (route === 'sounds' && !soundsVisited) setSoundsVisited(true);

  // An address that is no page goes to Create (product decision: no "not found" page).
  useEffect(() => {
    if (!known) redirect(ROUTE_PATHS.create);
  }, [known]);

  // Title per page. After an in-app navigation (not the first load), focus the page's heading.
  const firstRoute = useRef(true);
  useEffect(() => {
    document.title = `${PAGE_LABELS[route]} · Streusel`;
    if (firstRoute.current) {
      firstRoute.current = false;
      return;
    }
    document.querySelector<HTMLElement>(`[data-page-heading="${route}"]`)?.focus();
  }, [route]);

  // Create is a full-screen workspace (#46): no page scroll, no padding, the nav auto-collapsed.
  // `overflow-clip`, not `hidden`: a hidden container can still be scrolled by focus or
  // scrollIntoView; a clipped one can't (#86). The editor and panel content scroll inside it.
  const workspace = route === 'create';

  return (
    <div className={cn('flex', workspace ? 'h-dvh overflow-clip' : 'min-h-screen')}>
      <SideNav
        route={route}
        sourceUrl={sourceUrl}
        autoCollapse={workspace}
        className="hidden md:flex"
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <MobileNav route={route} sourceUrl={sourceUrl} className="md:hidden" />
        <main
          className={cn(
            'w-full flex-1',
            workspace ? 'flex min-h-0 flex-col' : 'mx-auto max-w-4xl space-y-6 px-4 py-8',
          )}
        >
          <CreatePage active={workspace} tracks={tracks} />
          {route === 'library' && <LibraryPage tracks={tracks} />}
          {route === 'imports' && <ImportsPage tracks={tracks} conversion={conversion} />}
          {soundsVisited && <SoundsPage active={route === 'sounds'} />}
        </main>
      </div>
      {tracks.dialogs}
    </div>
  );
}
