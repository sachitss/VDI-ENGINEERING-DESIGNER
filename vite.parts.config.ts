import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The standard parts library as its own self-contained file, dist-parts/parts.html.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: { outDir: 'dist-parts', chunkSizeWarningLimit: 3000, rollupOptions: { input: 'parts.html' } },
});
