import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// CI machines are slower than laptops: give async UI waits headroom (default 1 s).
configure({ asyncUtilTimeout: 5000 });

// jsdom has no layout; CodeMirror measures text ranges.
const emptyRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
Range.prototype.getClientRects ??= emptyRects;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

// jsdom has no canvas: the editor's minimap (#197) then draws labels and its viewport box only.
HTMLCanvasElement.prototype.getContext = (() =>
  null) as typeof HTMLCanvasElement.prototype.getContext;

// jsdom has no ResizeObserver either; nothing is ever resized in it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// jsdom has no layout, so the side panel's resizable layout is a pass-through here (see the mock).
vi.mock('react-resizable-panels', () => import('./resizable-mock'));

afterEach(() => {
  cleanup();
  localStorage.clear();
});
