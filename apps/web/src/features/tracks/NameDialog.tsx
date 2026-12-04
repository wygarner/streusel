import { TrackName } from '@streusel/shared';
import { useEffect, useState, type FormEvent } from 'react';
import type { ClientErrorCode } from '../../api/client';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { trackErrorMessage } from './messages';

export interface NameRequest {
  title: string;
  description: string;
  submitLabel: string;
  initialName: string;
  /** Resolves null on success, or the error code to show inline (the dialog stays open). */
  onSubmit: (name: string) => Promise<ClientErrorCode | null>;
}

/** Asks for a track name (Save, Rename). Errors show inline; the dialog closes only on success. */
export function NameDialog({
  request,
  onClose,
}: {
  request: NameRequest | null;
  onClose: () => void;
}) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<ClientErrorCode | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setValue(request?.initialName ?? '');
    setError(null);
    setBusy(false);
  }, [request]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!request || busy) return;
    // Checked here for a quick message; the API validates again.
    const parsed = TrackName.safeParse(value);
    if (!parsed.success) return setError('invalid_name');
    setBusy(true);
    const result = await request.onSubmit(parsed.data);
    setBusy(false);
    if (result) setError(result);
    else onClose();
  };

  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogTitle className="text-lg font-semibold">{request?.title}</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">
          {request?.description}
        </DialogDescription>
        <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-3">
          <label className="block text-sm font-medium" htmlFor="track-name">
            Name
          </label>
          <Input
            id="track-name"
            value={value}
            maxLength={100}
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'track-name-error' : undefined}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            autoFocus
          />
          {error && (
            <p id="track-name-error" role="alert" className="text-sm text-destructive">
              {trackErrorMessage(error)}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || value.trim().length === 0}>
              {request?.submitLabel}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
