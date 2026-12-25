import http from 'node:http';
import optimizeLocales from '@react-aria/optimize-locales-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type ProxyOptions } from 'vite';
import { compression } from 'vite-plugin-compression2';

const apiTarget = process.env.OFFICE_API_URL ?? 'http://localhost:8787';

/**
 * How the dev server forwards to the API. Without an agent Vite's proxy (http-proxy-3) opens a
 * new connection per request and asks for `Connection: close` – an editor's burst is a hundred
 * connections a second, and the API under Bun now and then drops one natively with a request in
 * flight (its handler answers, the JS side never hears of the close): a 502 „socket hang up“
 * (docs/agent-notes.md). Kept-alive connections avoid that churn; Bun's server never closes an
 * idle one, so no request lands on a socket being closed.
 *
 * The API gone mid-answer (`bun --watch` starts it anew at every change): http-proxy leaves the
 * page's side open, so a live stream looked alive and stayed silent – no call rang any more until
 * the page was loaded again. Cut there too, the page connects anew.
 */
const apiProxy: ProxyOptions = {
  target: apiTarget,
  changeOrigin: true,
  agent: new http.Agent({ keepAlive: true }),
  configure: (proxy) => {
    proxy.on('proxyRes', (answer, _request, response) => {
      answer.on('close', () => {
        if (!answer.complete) response.destroy();
      });
    });
  },
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // React Aria's own words in the app's one language (`I18nProvider`) and its fallback, not in 34.
    { ...optimizeLocales.vite({ locales: ['de-DE', 'en-US'] }), apply: 'build' },
    // The assets once more as Brotli: the API sends them as they are (`http/static.ts`).
    compression({ algorithms: ['brotliCompress'], include: /assets\/.*\.(js|css|json|svg)$/ }),
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          // What nearly every page needs in three files instead of some forty. The libraries apart
          // from our code: a release changes ours, theirs stay in the browser's cache.
          groups: [
            {
              name: 'framework',
              test: /node_modules[\\/](react|react-dom|scheduler|react-router|@tanstack[\\/][^\\/]+)[\\/]/,
              priority: 3,
            },
            { name: 'libraries', test: /node_modules/, minShareCount: 12, priority: 2 },
            { name: 'common', minShareCount: 12, priority: 1 },
          ],
        },
      },
    },
  },
  resolve: {
    alias: { '@': new URL('./src', import.meta.url).pathname },
    // Pages live (Tiptap on Yjs): one copy each, or plugin keys and Yjs types stop matching.
    dedupe: [
      'yjs',
      'y-protocols',
      'lib0',
      '@tiptap/pm',
      '@tiptap/core',
      '@tiptap/y-tiptap',
      'prosemirror-model',
      'prosemirror-state',
      'prosemirror-view',
      'prosemirror-transform',
    ],
  },
  server: {
    port: 5173,
    // The e2e suite's server (`e2e/playwright.config.ts`) ignores edits to the checkout: other
    // agents save files in it while a run goes on, and a hot update remounts the open page – a
    // page mid-drag lost its gesture.
    ...(process.env.OFFICE_E2E_NO_WATCH ? { watch: null, hmr: false } : {}),
    proxy: {
      '/api': apiProxy,
      '/files': apiProxy,
    },
  },
});
