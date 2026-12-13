import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The dev server is started from server/index.js (middleware mode), so no port is set here.
export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
});
