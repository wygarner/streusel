import { randomUUID } from 'node:crypto';
import {
  access,
  link,
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, resolve } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import {
  MAX_TRACKS_PER_SECTION,
  patternPreview,
  TrackName,
  TrackSection,
  type PatternSummary,
  type Track,
  type TrackSummary,
} from '@streusel/shared';

/** The most a pattern list reads from each file to build its preview (C3). */
export const PREVIEW_READ_BYTES = 4 * 1024;

export interface PatternList {
  tracks: PatternSummary[];
  /** Listed files whose preview couldn't be read. They are left out of `tracks`. */
  unreadable: number;
}

export type TrackStorageErrorCode =
  'not_found' | 'name_taken' | 'tracks_full' | 'tracks_unavailable';

export class TrackStorageError extends Error {
  constructor(
    readonly code: TrackStorageErrorCode,
    readonly errCode?: string,
  ) {
    super(code);
    this.name = 'TrackStorageError';
  }
}

export interface TrackStorage {
  list(section: TrackSection): Promise<TrackSummary[]>;
  listPatterns(): Promise<PatternList>;
  read(section: TrackSection, name: TrackName): Promise<Track>;
  create(
    section: TrackSection,
    name: TrackName,
    code: string,
    options?: { uniqueName?: boolean },
  ): Promise<TrackSummary>;
  overwrite(section: TrackSection, name: TrackName, code: string): Promise<TrackSummary>;
  rename(section: TrackSection, name: TrackName, newName: TrackName): Promise<TrackSummary>;
  delete(section: TrackSection, name: TrackName): Promise<void>;
  ensureReady(): Promise<void>;
  cleanTemp(now?: number): Promise<number>;
}

function systemCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | null)?.code;
}

function unavailable(error: unknown): TrackStorageError {
  return new TrackStorageError('tracks_unavailable', systemCode(error) ?? 'UNKNOWN');
}

function isMissing(error: unknown): boolean {
  return systemCode(error) === 'ENOENT';
}

export class FsTrackStorage implements TrackStorage {
  private operation = Promise.resolve();

  constructor(private readonly root: string) {}

  private sectionDir(section: TrackSection): string {
    return resolve(this.root, TrackSection.parse(section));
  }

  private trackPath(section: TrackSection, name: TrackName): string {
    const dir = this.sectionDir(section);
    const safeName = TrackName.parse(name);
    const path = resolve(dir, `${safeName}.js`);
    if (resolve(path, '..') !== dir) throw new TrackStorageError('not_found');
    return path;
  }

  private async exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const previous = this.operation;
    let release!: () => void;
    this.operation = new Promise<void>((resolvePromise) => {
      release = resolvePromise;
    });
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  private async regularFile(path: string): Promise<boolean> {
    try {
      return (await lstat(path)).isFile();
    } catch (error) {
      if (isMissing(error)) return false;
      throw unavailable(error);
    }
  }

  private async names(section: TrackSection): Promise<string[]> {
    try {
      return await readdir(this.sectionDir(section));
    } catch (error) {
      throw unavailable(error);
    }
  }

  private async caseInsensitiveName(
    section: TrackSection,
    name: TrackName,
    excluding?: TrackName,
  ): Promise<string | undefined> {
    const wanted = name.toLocaleLowerCase('en-US');
    const excluded = excluding?.toLocaleLowerCase('en-US');
    for (const file of await this.names(section)) {
      if (!file.endsWith('.js') || file.startsWith('.')) continue;
      const existing = file.slice(0, -3);
      if (!TrackName.safeParse(existing).success) continue;
      const folded = existing.toLocaleLowerCase('en-US');
      if (folded === wanted && folded !== excluded) return existing;
    }
    return undefined;
  }

  private async writeTemp(section: TrackSection, code: string): Promise<string> {
    const path = join(this.sectionDir(section), `.${randomUUID()}.tmp`);
    try {
      await writeFile(path, code, { encoding: 'utf8', flag: 'wx', mode: 0o644 });
      return path;
    } catch (error) {
      throw unavailable(error);
    }
  }

  private async removeTemp(path: string): Promise<void> {
    try {
      await unlink(path);
    } catch (error) {
      if (!isMissing(error)) throw unavailable(error);
    }
  }

  private async summary(section: TrackSection, name: TrackName): Promise<TrackSummary> {
    const path = this.trackPath(section, name);
    try {
      const stat = await lstat(path);
      if (!stat.isFile()) throw new TrackStorageError('not_found');
      return { section, name, savedAt: stat.mtime.toISOString() };
    } catch (error) {
      if (error instanceof TrackStorageError) throw error;
      if (isMissing(error)) throw new TrackStorageError('not_found');
      throw unavailable(error);
    }
  }

  async ensureReady(): Promise<void> {
    try {
      await mkdir(this.root, { recursive: true, mode: 0o755 });
      for (const section of TrackSection.options) {
        const dir = this.sectionDir(section);
        await mkdir(dir, { recursive: true, mode: 0o755 });
        await access(dir, constants.W_OK);
      }
    } catch (error) {
      throw unavailable(error);
    }
  }

  async list(section: TrackSection): Promise<TrackSummary[]> {
    const tracks: TrackSummary[] = [];
    for (const file of await this.names(section)) {
      if (!file.endsWith('.js') || file.startsWith('.')) continue;
      const parsed = TrackName.safeParse(file.slice(0, -3));
      if (!parsed.success) continue;
      const path = this.trackPath(section, parsed.data);
      try {
        const stat = await lstat(path);
        if (stat.isFile()) {
          tracks.push({ section, name: parsed.data, savedAt: stat.mtime.toISOString() });
        }
      } catch (error) {
        if (!isMissing(error)) throw unavailable(error);
      }
    }
    return tracks.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  async listPatterns(): Promise<PatternList> {
    const tracks: PatternSummary[] = [];
    let unreadable = 0;
    for (const summary of await this.list('patterns')) {
      try {
        const head = await this.readHead(this.trackPath('patterns', summary.name));
        tracks.push({ ...summary, section: 'patterns', preview: patternPreview(head) });
      } catch (error) {
        // Deleted between listing and reading: not unreadable, just gone.
        if (!isMissing(error)) unreadable += 1;
      }
    }
    return { tracks, unreadable };
  }

  /** At most PREVIEW_READ_BYTES from the start of a file, never the whole file. */
  private async readHead(path: string): Promise<string> {
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const buffer = Buffer.alloc(PREVIEW_READ_BYTES);
      const { bytesRead } = await handle.read(buffer, 0, PREVIEW_READ_BYTES, 0);
      // StringDecoder holds back a multi-byte character cut at the boundary instead of garbling it.
      return new StringDecoder('utf8').write(buffer.subarray(0, bytesRead));
    } finally {
      await handle.close();
    }
  }

  async read(section: TrackSection, name: TrackName): Promise<Track> {
    const summary = await this.summary(section, name);
    try {
      return { ...summary, code: await readFile(this.trackPath(section, name), 'utf8') };
    } catch (error) {
      if (isMissing(error)) throw new TrackStorageError('not_found');
      throw unavailable(error);
    }
  }

  async create(
    section: TrackSection,
    name: TrackName,
    code: string,
    options: { uniqueName?: boolean } = {},
  ): Promise<TrackSummary> {
    return this.exclusive(async () => {
      const existing = await this.list(section);
      if (existing.length >= MAX_TRACKS_PER_SECTION) throw new TrackStorageError('tracks_full');

      let selected = name;
      if (options.uniqueName) {
        let suffix = 1;
        while (await this.caseInsensitiveName(section, selected)) {
          suffix += 1;
          const tail = ` (${suffix})`;
          selected = TrackName.parse(`${name.slice(0, 100 - tail.length)}${tail}`);
        }
      } else if (await this.caseInsensitiveName(section, selected)) {
        throw new TrackStorageError('name_taken');
      }

      const temp = await this.writeTemp(section, code);
      try {
        await link(temp, this.trackPath(section, selected));
      } catch (error) {
        if (systemCode(error) === 'EEXIST') throw new TrackStorageError('name_taken');
        throw unavailable(error);
      } finally {
        await this.removeTemp(temp);
      }
      return this.summary(section, selected);
    });
  }

  async overwrite(section: TrackSection, name: TrackName, code: string): Promise<TrackSummary> {
    return this.exclusive(async () => {
      const path = this.trackPath(section, name);
      if (!(await this.regularFile(path))) throw new TrackStorageError('not_found');
      const temp = await this.writeTemp(section, code);
      try {
        await rename(temp, path);
      } catch (error) {
        throw unavailable(error);
      } finally {
        await this.removeTemp(temp);
      }
      return this.summary(section, name);
    });
  }

  async rename(section: TrackSection, name: TrackName, newName: TrackName): Promise<TrackSummary> {
    return this.exclusive(async () => {
      const from = this.trackPath(section, name);
      if (!(await this.regularFile(from))) throw new TrackStorageError('not_found');
      if (await this.caseInsensitiveName(section, newName, name)) {
        throw new TrackStorageError('name_taken');
      }
      try {
        await rename(from, this.trackPath(section, newName));
      } catch (error) {
        if (isMissing(error)) throw new TrackStorageError('not_found');
        throw unavailable(error);
      }
      return this.summary(section, newName);
    });
  }

  async delete(section: TrackSection, name: TrackName): Promise<void> {
    return this.exclusive(async () => {
      const path = this.trackPath(section, name);
      if (!(await this.regularFile(path))) throw new TrackStorageError('not_found');
      try {
        await unlink(path);
      } catch (error) {
        if (isMissing(error)) throw new TrackStorageError('not_found');
        throw unavailable(error);
      }
    });
  }

  async cleanTemp(now = Date.now()): Promise<number> {
    let removed = 0;
    for (const section of TrackSection.options) {
      const dir = this.sectionDir(section);
      for (const file of await this.names(section)) {
        if (!file.startsWith('.') || !file.endsWith('.tmp')) continue;
        const path = join(dir, file);
        try {
          const stat = await lstat(path);
          if (stat.isFile() && now - stat.mtimeMs > 60 * 60 * 1000) {
            await unlink(path);
            removed += 1;
          }
        } catch (error) {
          if (!isMissing(error)) throw unavailable(error);
        }
      }
    }
    return removed;
  }
}
