import type { EditorView } from '@codemirror/view';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu';
import { Input } from '../../components/ui/input';
import {
  addLaneAfter,
  copySelectedBars,
  pasteBarsAt,
  type PlaylistMenuRequest,
} from './playlist-bars';
import { validateLaneName } from './playlist-edit';
import { playlistField } from './playlist-section';

/** The playlist section's right-click menu (#221, spec §4). */
export function PlaylistMenu({
  menu,
  onClose,
  onAddLane,
}: {
  menu: { view: EditorView; request: PlaylistMenuRequest } | null;
  onClose: () => void;
  onAddLane: (view: EditorView, afterLane: string | null) => void;
}) {
  if (!menu) return null;
  const { view, request } = menu;
  const bars = () => view.state.field(playlistField, false)?.bars ?? 0;
  return (
    <DropdownMenu open onOpenChange={(open) => !open && onClose()} modal={false}>
      <DropdownMenuTrigger asChild>
        <span
          aria-hidden="true"
          style={{ position: 'fixed', left: request.x, top: request.y, width: 0, height: 0 }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        aria-label="Playlist"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          view.focus();
        }}
      >
        <DropdownMenuItem disabled={!request.can.copy} onSelect={() => copySelectedBars(view)}>
          Copy bars
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!request.can.paste}
          onSelect={() => pasteBarsAt(view, request.bar)}
        >
          Paste bars before bar {request.bar + 1}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!request.can.paste} onSelect={() => pasteBarsAt(view, bars())}>
          Paste at end
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={!request.can.addLane}
          onSelect={() => onAddLane(view, request.lane)}
        >
          Add lane…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Asks for a new lane's name (#221, spec §5). The name is checked as it is typed. */
export function AddLaneDialog({
  target,
  onClose,
}: {
  target: { view: EditorView; afterLane: string | null } | null;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const section = target?.view.state.field(playlistField, false) ?? null;
  const error = section ? validateLaneName(section, name.trim()) : 'There is no playlist.';
  const close = () => {
    setName('');
    onClose();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!target || error) return;
    addLaneAfter(target.view, name.trim(), target.afterLane);
    close();
  };
  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && close()}>
      <DialogContent
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          target?.view.focus();
        }}
      >
        <form onSubmit={submit} className="flex flex-col gap-3">
          <DialogTitle className="text-base font-semibold">Add lane</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Adds a row of rests for every bar to the playlist, and an entry with no clips to the
            lanes table.
          </DialogDescription>
          <label className="flex flex-col gap-1 text-sm">
            Lane name
            <Input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={name !== '' && !!error}
              aria-describedby="add-lane-error"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <p id="add-lane-error" className="min-h-5 text-sm text-destructive" role="status">
            {name !== '' ? error : ''}
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={!!error}>
              Add lane
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
