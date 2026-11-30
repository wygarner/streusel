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

/** `confirm(options)` resolves true when the user confirms, false when they cancel or dismiss. */
export function useConfirm() {
  const [pending, setPending] = useState<Pending | null>(null);
  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => setPending({ ...options, resolve })),
    [],
  );
  const finish = (ok: boolean) => {
    pending?.resolve(ok);
    setPending(null);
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
