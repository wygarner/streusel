import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTracks } from './features/tracks/useTracks';
import { removeRetired } from './lib/storage';
import { cn } from './lib/utils';
import { useConversion, type ConversionTimings } from './features/convert/useConversion';
import { PAGE_LABELS } from './features/nav/items';
import { MobileNav } from './features/nav/MobileNav';
import { SideNav } from './features/nav/SideNav';
import { createPath, redirect, replace, ROUTE_PATHS, useRoute } from './lib/router';
import { useUnsavedChanges } from './lib/useUnsavedChanges';
import { CreatePage } from './pages/CreatePage';
import { ImportsPage } from './pages/ImportsPage';
import { LibraryPage } from './pages/LibraryPage';
import { SoundsPage } from './pages/SoundsPage';

/**
 * What a new track starts from (first load and New, #93): the Streusel code standard (#68) with labels
 * (#84): a four-on-the-floor groove on a TR-909 kick and D-70 hats with a jvbass line (#111), each part with a
 * full set of sliders that start inside their ranges, and a labelled piano roll.
 */
export const STARTER_CODE = `// @details Written with Streusel Create.
setcpm(120/4)

// Drums: a four-on-the-floor kick with offbeat hats.
// Write your own pattern here, or convert audio on Imports.
const drums = {
  kick: s("bd*4").bank("RolandTR909")
    .gain(slider(1, 0, 1))
    .speed(slider(0.5, 0.5, 2))
    .pan(slider(0.6, 0, 1))
    .lpf(slider(20000, 100, 20000))
    .hpf(slider(20, 20, 2000))
    .room(slider(0.07, 0, 1))
    .delay(slider(0, 0, 1))
    .shape(slider(0, 0, 0.9))
    .crush(slider(16, 1, 16)),
  hats: s("[~ hh]*4").bank("RolandD70")
    .gain(slider(0.75, 0, 1))
    .speed(slider(1, 0.5, 2))
    .pan(slider(0.5, 0, 1))
    .lpf(slider(20000, 100, 20000))
    .hpf(slider(191.45, 20, 8000))
    .room(slider(0.0, 0, 1))
    .delay(slider(0, 0, 1))
    .shape(slider(0.14, 0, 0.9))
    .crush(slider(12.31, 1, 16)),
}

// Bass
const bass = note("<[a1 ~ ~ ~ ~ ~ ~ ~]>")
  .s("jvbass")
  .gain(slider(0.71, 0, 1))
  .pan(slider(0.5, 0, 1))
  .lpf(slider(1500, 100, 8000))
  .lpq(slider(1, 0, 20))
  .hpf(slider(20, 20, 500))
  .room(slider(0, 0, 1))
  .delay(slider(0, 0, 1))
  .shape(slider(0, 0, 0.9))
  .crush(slider(16, 1, 16))

// Mix: one line per instrument. Comment a line out to mute it.
stack(
  stack(...Object.values(drums)).color("orange").label("drums"),
  bass.color("dodgerblue").label("bass"),
).pianoroll({ labels: 1 })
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
  const { route, known, location, createTarget } = useRoute();
  const tracks = useTracks({
    starterCode: STARTER_CODE,
    createTarget,
    createActive: route === 'create',
  });
  const conversion = useConversion({
    onSaved: tracks.importSaved,
    timings,
    enabled: route === 'imports',
  });
  // A browser-held AI key from before #57 is no longer used: don't leave it behind.
  useEffect(removeRetired, []);
  useUnsavedChanges({
    active: route === 'create',
    dirty: tracks.dirty,
    confirmLeave: tracks.confirmLeave,
  });
  // Sounds loads its own player, so it mounts on the first visit only (Create's player isn't slowed
  // until then), then stays mounted and hidden like Create, keeping its loaded sounds.
  const [soundsVisited, setSoundsVisited] = useState(route === 'sounds');
  if (route === 'sounds' && !soundsVisited) setSoundsVisited(true);

  // An address that is no page goes to Create (product decision: no "not found" page).
  useEffect(() => {
    if (!known) redirect(ROUTE_PATHS.create);
  }, [known]);

  // Returning from another page keeps the mounted saved document and restores its canonical URL.
  // A Back/Forward transition between two Create documents is left alone for URL loading below.
  const previousRoute = useRef(route);
  useLayoutEffect(() => {
    const prior = previousRoute.current;
    previousRoute.current = route;
    if (!known || route !== 'create') return;
    if (prior !== 'create' && createTarget.kind === 'base' && tracks.current.kind !== 'new') {
      replace(createPath(tracks.current.token));
      return;
    }
    if (createTarget.kind === 'base' && location !== createPath()) replace(createPath());
  }, [createTarget.kind, known, location, route, tracks.current]);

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
  const createHref =
    tracks.current.kind === 'new' ? createPath() : createPath(tracks.current.token);

  return (
    <div className={cn('flex', workspace ? 'h-dvh overflow-clip' : 'min-h-screen')}>
      <SideNav
        route={route}
        sourceUrl={sourceUrl}
        autoCollapse={workspace}
        createHref={createHref}
        className="hidden md:flex"
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <MobileNav
          route={route}
          sourceUrl={sourceUrl}
          createHref={createHref}
          className="md:hidden"
        />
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
