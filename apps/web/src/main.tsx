import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

const sourceUrl = import.meta.env.VITE_SOURCE_URL ?? 'https://github.com/wygarner/streusel';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App sourceUrl={sourceUrl} />
  </StrictMode>,
);
