import type { ClientErrorCode } from '../../api/client';
import { FAILURE_MESSAGES } from '../convert/messages';

/** Plain copy for a failed track action. Name problems read as instructions, not errors. */
export function trackErrorMessage(code: ClientErrorCode): string {
  switch (code) {
    case 'invalid_name':
      return 'Use 1–100 characters, without / \\ : * ? " < > |, and don’t start with a dot or end with a dot or space.';
    case 'name_taken':
      return 'A track in this section already uses that name. Choose another.';
    case 'not_found':
      return 'That track no longer exists. It may have been renamed or deleted.';
    case 'too_large':
      return 'This track is too large to save.';
    default:
      return FAILURE_MESSAGES[code];
  }
}

/** Client log line for a failed track action: the action and the API error code only. */
export function logTrackFailure(action: string, code: ClientErrorCode): void {
  console.warn('[streusel] track action failed', { action, code });
}
