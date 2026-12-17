import http from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const apiTarget = process.env.OFFICE_API_URL ?? 'http://localhost:8787';

/**
 * How the dev server forwards to the API. Without an agent Vite's proxy (http-proxy-3) opens a
 * new connection per request and asks for `Connection: close` – an editor's burst is a hundred
 * connections a second, and the API under Bun now and then drops one natively with a request in
 * flight (its handler answers, the JS side never hears of the close): a 502 „socket hang up“
 * (docs/agent-notes.md). Kept-alive connections avoid that churn; Bun's server never closes an
 * idle one, so no request lands on a socket being closed.
 */
const apiProxy = {
  target: apiTarget,
  changeOrigin: true,
  agent: new http.Agent({ keepAlive: true }),
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
      // AI apps find how to sign in at the origin's root (MCP, OAuth).
      '/.well-known': apiProxy,
    },
  },
});
