import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
// @ts-expect-error Shared plain JS Vercel handler.
import chess from './api/chess.js';

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'chess-archives',
    configureServer(server) { server.middlewares.use('/api/chess', chess); },
    configurePreviewServer(server) { server.middlewares.use('/api/chess', chess); },
  }],
  server: {
    port: 5173,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
});
