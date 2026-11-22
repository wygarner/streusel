import { ToolError } from '@streusel/prompts';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { CatalogGroup } from '../../protocol/player';
import { usePlayer } from '../player/usePlayer';

/** How long `search_sounds` waits for the preview player's catalogue (A10). */
export const CATALOG_WAIT_MS = 5_000;

export interface SoundCatalog {
  /** Create's preview-only player (the Sounds tab renders its frame). Never receives pattern code. */
  player: ReturnType<typeof usePlayer>;
  /** True once the Sounds tab was opened or the agent asked for sounds: the frame must be mounted. */
  needed: boolean;
  /**
   * The trusted catalogue, from the preview-only player only (never Create's player, which runs user
   * code). Mounts the player if needed. Rejects with `ToolError('unavailable')` after `CATALOG_WAIT_MS`.
   */
  waitForCatalog(signal?: AbortSignal): Promise<readonly CatalogGroup[]>;
  /** The Sounds tab was opened: mount the frame. */
  markNeeded(): void;
}

const Context = createContext<SoundCatalog | null>(null);

/**
 * Owns Create's preview-only sound player (#54, task brief A10), so the Sounds tab and the agent's
 * `search_sounds` share one trusted catalogue. Lives on the Create page, which is never unmounted.
 */
export function SoundCatalogProvider({ children }: { children: ReactNode }) {
  const player = usePlayer();
  const [needed, setNeeded] = useState(false);
  const catalog = useRef<readonly CatalogGroup[] | null>(null);
  const waiters = useRef(new Set<(groups: readonly CatalogGroup[]) => void>());

  useEffect(() => {
    if (!player.catalog) return;
    catalog.current = player.catalog;
    for (const resolve of waiters.current) resolve(player.catalog);
    waiters.current.clear();
  }, [player.catalog]);

  const waitForCatalog = useCallback((signal?: AbortSignal) => {
    if (catalog.current) return Promise.resolve(catalog.current);
    setNeeded(true);
    return new Promise<readonly CatalogGroup[]>((resolve, reject) => {
      const done = () => {
        clearTimeout(timer);
        waiters.current.delete(onCatalog);
        signal?.removeEventListener('abort', onAbort);
      };
      const onCatalog = (groups: readonly CatalogGroup[]) => {
        done();
        resolve(groups);
      };
      const onAbort = () => {
        done();
        reject(new DOMException('Aborted', 'AbortError'));
      };
      const timer = setTimeout(() => {
        done();
        reject(new ToolError('unavailable'));
      }, CATALOG_WAIT_MS);
      waiters.current.add(onCatalog);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }, []);

  const markNeeded = useCallback(() => setNeeded(true), []);
  const value = useMemo<SoundCatalog>(
    () => ({ player, needed, waitForCatalog, markNeeded }),
    [player, needed, waitForCatalog, markNeeded],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSoundCatalog(): SoundCatalog {
  const value = useContext(Context);
  if (!value) throw new Error('useSoundCatalog needs a SoundCatalogProvider');
  return value;
}
