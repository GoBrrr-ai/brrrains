// vite.config.js — builds the Sanctuary SPA (pages/) to pages/dist.
// The game itself stays dependency-free; this toolchain is dev-only.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: 'pages',
    plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.join(ROOT, 'pages/src'),
      '~root': ROOT, // shared dependency-free game modules (e.g. src/ui/brainview.js)
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.join(ROOT, 'pages/index.html'),
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === 'hud' ? 'hud.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
  server: {
    port: 5174,
    proxy: { '/api': 'http://localhost:8123' }, // dev: API on the real server
    fs: { allow: [ROOT] },
  },
});
