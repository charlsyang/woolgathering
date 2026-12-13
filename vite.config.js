import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5280, host: true },
  build: { target: 'es2020', chunkSizeWarningLimit: 1200 },
});
