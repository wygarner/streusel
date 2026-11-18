import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin, type UserConfig } from 'vite';
import { PARENT_CSP, playerCsp } from './src/csp.ts';

const root = import.meta.dirname;

// Two production builds (`pnpm build`):
//   1. the app (index.html + /assets), with its CSP as a meta tag;
//   2. `--mode player`: player.html as one self-contained file. The player runs in an opaque-origin
//      sandbox, which sends no cookies, so it must not need any request to our server after the page
//      itself: behind a cookie-based edge login (ngrok OAuth on the hosted instance) such requests are
//      answered by the login, not the app. See player-sandbox.md.

/** Adds the app's CSP as a meta tag. Dev skips it: HMR needs inline scripts. */
function appCsp(): Plugin {
  return {
    name: 'streusel-app-csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: PARENT_CSP },
        injectTo: 'head-prepend',
      },
    ],
  };
}

/**
 * Text that would end or confuse an inline <script> element. Only ever appears inside string or regex
 * literals in a bundle, where `\x3C` means the same `<`.
 */
const escapeInlineScript = (code: string) => code.replace(/<(\/?script|!--)/gi, '\\x3C$1');

/**
 * Inlines the player's single JS chunk into player.html, removes the chunk from the output, and adds the
 * player CSP with the inline script's sha256 hash.
 */
function inlinePlayer(): Plugin {
  return {
    name: 'streusel-inline-player',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const html = bundle['player.html'];
        if (!html || html.type !== 'asset') this.error('player.html missing from the player build');
        const chunks = Object.values(bundle).filter((f) => f.type === 'chunk');
        if (chunks.length !== 1) {
          this.error(`expected one player chunk, got ${chunks.length}: code splitting must be off`);
        }
        const chunk = chunks[0]!;
        if (chunk.type !== 'chunk') return;
        const code = escapeInlineScript(chunk.code);
        const hash = `sha256-${createHash('sha256').update(code).digest('base64')}`;
        const csp = `<meta http-equiv="Content-Security-Policy" content="${playerCsp([hash])}" />`;

        let out = String(html.source)
          .replace(/<link rel="modulepreload"[^>]*>\s*/g, '')
          .replace(
            /<script type="module"[^>]*src="[^"]*"[^>]*><\/script>/,
            () => '<!--player-script-->',
          );
        if (!out.includes('<!--player-script-->'))
          this.error('player.html has no module script to inline');
        // The script goes at the end of <body>, after the #start button it wires up.
        out = out
          .replace('<!--player-script-->', '')
          .replace('</body>', () => `<script type="module">${code}</script>\n  </body>`)
          .replace('<head>', () => `<head>\n    ${csp}`);
        html.source = out;
        delete bundle[chunk.fileName];
        if (chunk.sourcemapFileName) delete bundle[chunk.sourcemapFileName];
      },
    },
  };
}

export default defineConfig(({ mode }): UserConfig =>
  mode === 'player'
    ? {
        plugins: [inlinePlayer()],
        build: {
          emptyOutDir: false, // the app build ran first into the same dist/
          modulePreload: { polyfill: false }, // one inline script: nothing to preload
          rollupOptions: {
            input: { player: resolve(root, 'player.html') },
            output: { inlineDynamicImports: true },
          },
        },
      }
    : {
        plugins: [react(), tailwindcss(), appCsp()],
        build: {
          rollupOptions: { input: { main: resolve(root, 'index.html') } },
        },
        server: {
          // Dev only: the player isn't inlined under `vite dev`, so its opaque-origin frame loads
          // modules from the dev server with `Origin: null`.
          cors: { origin: ['null', /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/] },
          proxy: {
            // Mirrors Caddy in the web image: /api/* → the API, prefix stripped.
            '/api': {
              target: 'http://localhost:3000',
              rewrite: (path) => path.replace(/^\/api/, ''),
            },
          },
        },
      },
);
