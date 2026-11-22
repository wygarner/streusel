import type { ClientErrorCode } from '../../api/client';

/** Every way a conversion (or its save to Imports) can fail. */
export type FailureCode = ClientErrorCode | 'expired' | 'pattern_failed';

/** Plain, safe copy for each failure. Typed as a full record: a new code fails the typecheck. */
export const FAILURE_MESSAGES: Record<FailureCode, string> = {
  conversion_disabled: 'Conversion is turned off on this server right now.',
  conversion_not_set_up: 'Conversion isn’t set up on this server yet.',
  unsupported_format: 'That file type isn’t supported. Try WAV, MP3, FLAC or OGG.',
  too_large: 'That file is too large for this server.',
  too_long: 'That track is too long for this server.',
  worker_failed: 'Something went wrong while converting. Try again, or try another file.',
  timeout: 'Conversion took too long and was stopped.',
  bad_request: 'The upload didn’t arrive correctly. Try again.',
  not_found: 'That conversion no longer exists.',
  unauthorized: 'The server refused this request.',
  rate_limited: 'Too many uploads for now. Wait a while and try again.',
  invalid_name: 'That track name isn’t valid.',
  name_taken: 'A track already uses that name.',
  read_only: 'Imports can’t be overwritten.',
  not_ready: 'That conversion isn’t ready to save.',
  already_imported: 'That conversion was already saved.',
  tracks_full: 'This track folder is full.',
  tracks_unavailable: 'Saved tracks are unavailable right now.',
  // AI route codes (#57). Conversion never returns them; listed because this record is exhaustive.
  ai_not_configured: 'AI isn’t set up on this server. Add an Anthropic key to its configuration.',
  ai_auth: 'Anthropic rejected this server’s key. Check the server configuration.',
  ai_rate_limited: 'Anthropic is rate-limiting this server. Wait a moment and try again.',
  ai_provider_unavailable: 'Couldn’t reach Anthropic from this server. Try again.',
  ai_failed: 'The AI request failed. Try again.',
  expired: 'That conversion’s result has expired. Convert the file again.',
  network: 'Couldn’t reach the server. Check your connection and try again.',
  bad_response: 'The server sent a response we didn’t understand. Try again.',
  pattern_failed:
    'We converted your audio but couldn’t build a pattern from it. Try converting again.',
};

export type Stage =
  'uploading' | 'queued' | 'separating' | 'transcribing' | 'generating' | 'saving';

export const STAGES: readonly { stage: Stage; label: string }[] = [
  { stage: 'uploading', label: 'Uploading' },
  { stage: 'queued', label: 'Waiting for a worker' },
  { stage: 'separating', label: 'Separating stems' },
  { stage: 'transcribing', label: 'Transcribing notes' },
  { stage: 'generating', label: 'Writing the pattern' },
  { stage: 'saving', label: 'Saving to Imports' },
];
