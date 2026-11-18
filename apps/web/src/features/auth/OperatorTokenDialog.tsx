import { useCallback, useState, type FormEvent } from 'react';
import type { AskForToken } from '../../api/operator-token';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';

interface Request {
  rejected: boolean;
  resolve: (token: string | null) => void;
}

const MIN_LENGTH = 16;

/** Prompts for the operator token when the API answers 401. Returns `ask` and the dialog to render. */
export function useOperatorTokenPrompt() {
  const [request, setRequest] = useState<Request | null>(null);
  const ask = useCallback<AskForToken>(
    (rejected) => new Promise((resolve) => setRequest({ rejected, resolve })),
    [],
  );
  const finish = useCallback(
    (token: string | null) => {
      request?.resolve(token);
      setRequest(null);
    },
    [request],
  );
  const dialog = <OperatorTokenDialog request={request} onFinish={finish} />;
  return { ask, dialog };
}

function OperatorTokenDialog({
  request,
  onFinish,
}: {
  request: Request | null;
  onFinish: (token: string | null) => void;
}) {
  const [value, setValue] = useState('');
  const tooShort = value.trim().length < MIN_LENGTH;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (tooShort) return;
    const token = value.trim();
    setValue('');
    onFinish(token);
  };

  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) {
          setValue('');
          onFinish(null);
        }
      }}
    >
      <DialogContent>
        <DialogTitle className="text-lg font-semibold">Operator token</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">
          This server is protected by a token. Ask its operator for it. It’s stored only in this
          browser.
        </DialogDescription>
        <form onSubmit={submit} className="mt-4 space-y-3">
          {request?.rejected && (
            <p role="alert" className="text-sm text-destructive">
              That token wasn’t accepted. Check it and try again.
            </p>
          )}
          <label className="block text-sm font-medium" htmlFor="operator-token">
            Token
          </label>
          <Input
            id="operator-token"
            type="password"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onFinish(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={tooShort}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
