import { useEffect, useRef, useState } from 'react';
import { useOperatorTokenPrompt } from './features/auth/OperatorTokenDialog';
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

// Convert a track above, or write your own pattern here.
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
 * The app shell: side nav and its pages (product doc: side-navigation). Editor text and the
 * conversion live here, above the pages, so moving between pages keeps them.
 */
export function App({ sourceUrl, timings }: AppProps) {
  const [code, setCode] = useState(STARTER_CODE);
  const { ask, dialog } = useOperatorTokenPrompt();
  const conversion = useConversion({ ask, onSource: setCode, timings });
  const { route, known } = useRoute();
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

  return (
    <div className="flex min-h-screen">
      <SideNav route={route} className="hidden md:flex" />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileNav route={route} className="md:hidden" />
        <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 px-4 py-8">
          <CreatePage
            active={route === 'create'}
            code={code}
            onCodeChange={setCode}
            conversion={conversion}
          />
          {route === 'library' && <LibraryPage />}
          {route === 'imports' && <ImportsPage />}
          {soundsVisited && <SoundsPage active={route === 'sounds'} />}
        </main>
        <footer className="mx-auto w-full max-w-4xl px-4 pb-8 text-sm text-muted-foreground">
          {/* AGPL-3.0 §13: offer the source to everyone who uses the app over a network. */}
          <a className="underline" href={sourceUrl}>
            Source code (AGPL-3.0)
          </a>
        </footer>
      </div>
      {dialog}
    </div>
  );
}
