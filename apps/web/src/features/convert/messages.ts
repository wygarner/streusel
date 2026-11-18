import type { ClientErrorCode } from '../../api/client';

/** Every way a conversion can end without source in the editor. */
export type FailureCode = ClientErrorCode | 'expired' | 'pattern_failed';

/** Plain, safe copy for each failure. Typed as a full record: a new code fails the typecheck. */
export const FAILURE_MESSAGES: Record<FailureCode, string> = {
  conversion_disabled: 'Conversion is turned off on this server right now.',
  unsupported_format: 'That file type isn’t supported. Try WAV, MP3, FLAC or OGG.',
  too_large: 'That file is too large for this server.',
  too_long: 'That track is too long for this server.',
  worker_failed: 'Something went wrong while converting. Try again, or try another file.',
  timeout: 'Conversion took too long and was stopped.',
  bad_request: 'The upload didn’t arrive correctly. Try again.',
  not_found: 'That conversion no longer exists.',
  unauthorized: 'This server needs an operator token.',
  rate_limited: 'Too many uploads for now. Wait a while and try again.',
  expired: 'That conversion’s result has expired. Convert the file again.',
  network: 'Couldn’t reach the server. Check your connection and try again.',
  bad_response: 'The server sent a response we didn’t understand. Try again.',
  pattern_failed:
    'We converted your audio but couldn’t build a pattern from it. Try converting again.',
};

export type Stage = 'uploading' | 'queued' | 'separating' | 'transcribing' | 'generating';

export const STAGES: readonly { stage: Stage; label: string }[] = [
  { stage: 'uploading', label: 'Uploading' },
  { stage: 'queued', label: 'Waiting for a worker' },
  { stage: 'separating', label: 'Separating stems' },
  { stage: 'transcribing', label: 'Transcribing notes' },
  { stage: 'generating', label: 'Writing the pattern' },
];
