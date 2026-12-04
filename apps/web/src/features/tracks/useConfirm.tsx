import { useCallback, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog';

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface Pending extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

/**
 * `confirm(options)` resolves true when the user confirms, false when they cancel or dismiss. A
 * question asked while another is showing waits its turn, so every question gets an answer.
 */
export function useConfirm() {
  const [queue, setQueue] = useState<readonly Pending[]>([]);
  const pending = queue[0] ?? null;
  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => setQueue((q) => [...q, { ...options, resolve }])),
    [],
  );
  const finish = (ok: boolean) => {
    if (!pending) return;
    pending.resolve(ok);
    setQueue((q) => q.filter((p) => p !== pending));
  };
  const dialog = (
    <Dialog open={pending !== null} onOpenChange={(open) => !open && finish(false)}>
      <DialogContent role="alertdialog">
        <DialogTitle className="text-lg font-semibold">{pending?.title}</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">
          {pending?.description}
        </DialogDescription>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => finish(false)} autoFocus>
            {pending?.cancelLabel ?? 'Cancel'}
          </Button>
          <Button
            variant={pending?.destructive ? 'destructive' : 'default'}
            onClick={() => finish(true)}
          >
            {pending?.confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
  return { confirm, dialog };
}
