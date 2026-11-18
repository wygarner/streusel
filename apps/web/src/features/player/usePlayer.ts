import { useCallback, useEffect, useRef, useState } from 'react';
import { readFromPlayer, sendToPlayer } from '../../protocol/player';

export type PlayerStatus =
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'starting' }
  | { kind: 'playing' }
  | { kind: 'audio_blocked' }
  | { kind: 'error'; message: string };

/** Parent side of the sandboxed player. All traffic goes through the typed protocol. */
export function usePlayer() {
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const [status, setStatus] = useState<PlayerStatus>({ kind: 'loading' });
  const seq = useRef(0);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const msg = readFromPlayer(event, frameRef.current?.contentWindow ?? null);
      if (!msg) return;
      switch (msg.type) {
        case 'ready':
          setStatus({ kind: 'ready' });
          break;
        case 'playing':
          setStatus({ kind: 'playing' });
          break;
        case 'stopped':
          setStatus({ kind: 'ready' });
          break;
        case 'error':
          setStatus(
            msg.code === 'audio_blocked'
              ? { kind: 'audio_blocked' }
              : { kind: 'error', message: msg.message },
          );
          break;
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const play = useCallback((code: string) => {
    const target = frameRef.current?.contentWindow;
    if (!target) return;
    setStatus({ kind: 'starting' });
    sendToPlayer(target, { v: 1, type: 'evaluate', id: `e${++seq.current}`, code });
  }, []);

  const stop = useCallback(() => {
    const target = frameRef.current?.contentWindow;
    if (target) sendToPlayer(target, { v: 1, type: 'stop' });
  }, []);

  return { frameRef, status, play, stop };
}
