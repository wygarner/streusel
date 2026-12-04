import { AudioWaveform, FileAudio, Library, ListMusic, type LucideIcon } from 'lucide-react';
import { ROUTE_PATHS, type Route } from '../../lib/router';

export interface NavItem {
  route: Route;
  label: string;
  path: string;
  icon: LucideIcon;
}

/** The side nav's destinations, in display order (product doc: side-navigation). */
export const NAV_ITEMS: readonly NavItem[] = [
  { route: 'library', label: 'Library', path: ROUTE_PATHS.library, icon: Library },
  { route: 'imports', label: 'Imports', path: ROUTE_PATHS.imports, icon: FileAudio },
  { route: 'create', label: 'Create', path: ROUTE_PATHS.create, icon: AudioWaveform },
  { route: 'sounds', label: 'Sounds', path: ROUTE_PATHS.sounds, icon: ListMusic },
];

export const PAGE_LABELS: Record<Route, string> = {
  library: 'Library',
  imports: 'Imports',
  create: 'Create',
  sounds: 'Sounds',
};
