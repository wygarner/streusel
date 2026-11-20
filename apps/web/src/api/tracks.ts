// Saved tracks (#40): one typed function per route. Names are URL-encoded here and validated again by
// the API. Track names and code are user content: callers must never log them.
import {
  Track,
  TrackListResponse,
  TrackSummary,
  type CreateImportTrackRequest,
  type TrackSection,
} from '@streusel/shared';
import { z } from 'zod';
import { request } from './client';

const path = (section: TrackSection, name?: string) =>
  `/tracks/${section}${name === undefined ? '' : `/${encodeURIComponent(name)}`}`;

const jsonBody = (body: unknown): RequestInit => ({
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export async function listTracks(section: TrackSection): Promise<TrackSummary[]> {
  return (await request(path(section), { method: 'GET' }, TrackListResponse)).tracks;
}

export function getTrack(section: TrackSection, name: string): Promise<Track> {
  return request(path(section, name), { method: 'GET' }, Track);
}

/** A new Library track. A taken name is `name_taken`; nothing is ever overwritten. */
export function createLibraryTrack(name: string, code: string): Promise<TrackSummary> {
  return request(path('library'), { method: 'POST', ...jsonBody({ name, code }) }, TrackSummary);
}

/** Overwrites an existing Library track. Imports have no overwrite (the API answers `read_only`). */
export function overwriteLibraryTrack(name: string, code: string): Promise<TrackSummary> {
  return request(path('library', name), { method: 'PUT', ...jsonBody({ code }) }, TrackSummary);
}

/** Saves a finished conversion. The API may add a suffix to make the name unique. */
export function createImportTrack(body: CreateImportTrackRequest): Promise<TrackSummary> {
  return request(path('imports'), { method: 'POST', ...jsonBody(body) }, TrackSummary);
}

export function renameTrack(
  section: TrackSection,
  name: string,
  newName: string,
): Promise<TrackSummary> {
  return request(
    path(section, name),
    { method: 'PATCH', ...jsonBody({ name: newName }) },
    TrackSummary,
  );
}

export async function deleteTrack(section: TrackSection, name: string): Promise<void> {
  await request(path(section, name), { method: 'DELETE' }, z.undefined());
}
