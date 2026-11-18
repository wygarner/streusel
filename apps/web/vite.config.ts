import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { PARENT_CSP, PLAYER_CSP } from './src/csp.ts';

const root = import.meta.dirname;

/** Adds each page's CSP as a meta tag in production builds. Dev skips it: HMR needs inline scripts. */
function csp(): Plugin {
  return {
    name: 'streusel-csp',
    apply: 'build',
    transformIndexHtml(html, ctx) {
      const policy = ctx.filename.endsWith('player.html') ? PLAYER_CSP : PARENT_CSP;
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
          injectTo: 'head-prepend',
        },
      ];
    },
  };
}

// The player iframe has an opaque origin, so it fetches its module scripts with `Origin: null` in CORS
// mode. Same-server assets must allow that (Caddy does the same for /assets/* in production).
const cors = { origin: ['null', /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/] };

export default defineConfig({
  plugins: [react(), tailwindcss(), csp()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        player: resolve(root, 'player.html'),
      },
    },
  },
  server: {
    cors,
    proxy: {
      // Mirrors Caddy in the web image: /api/* → the API, prefix stripped.
      '/api': {
        target: 'http://localhost:3000',
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  preview: { cors },
});
