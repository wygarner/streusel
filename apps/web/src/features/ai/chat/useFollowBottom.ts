import { useCallback, useLayoutEffect, useRef } from 'react';
import type { Chat } from './useChat';

/** How far from the bottom still counts as being there (fractional scroll positions, zoom). */
const NEAR = 24;

/**
 * Keeps the chat thread at its bottom. Sending a message and a reply ending always go there; while a
 * reply streams, the thread follows it unless the user has scrolled up. A hidden thread (another tab,
 * a closed panel) can't be scrolled, so it catches up when it gets a size again.
 */
export function useFollowBottom({
  messages,
  busy,
  error,
  trimmed,
}: Pick<Chat, 'messages' | 'busy' | 'error' | 'trimmed'>) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const following = useRef(true);
  const wasBusy = useRef(busy);
  const empty = useRef(true);
  empty.current = messages.length === 0;

  const follow = useCallback(() => {
    const el = scroller.current;
    if (el && following.current && !empty.current) el.scrollTop = el.scrollHeight;
  }, []);

  const ref = useCallback(
    (el: HTMLDivElement) => {
      scroller.current = el;
      // Being shown, the visual appearing below, or the message box resizing all change its size.
      const observer = new ResizeObserver(follow);
      observer.observe(el);
      return () => {
        observer.disconnect();
        scroller.current = null;
      };
    },
    [follow],
  );

  useLayoutEffect(() => {
    if (busy !== wasBusy.current) following.current = true;
    wasBusy.current = busy;
    follow();
  }, [messages, busy, error, trimmed, follow]);

  const onScroll = useCallback(() => {
    const el = scroller.current;
    if (!el || el.clientHeight === 0) return;
    following.current = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR;
  }, []);

  return { ref, onScroll };
}
