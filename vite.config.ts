import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const noCrypto = fileURLToPath(new URL('./src/products/noCrypto.ts', import.meta.url));

// One self-contained HTML file: it opens without a server and without network access.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  resolve: { alias: { 'browserify-aes/browser.js': noCrypto, 'create-hash': noCrypto } },
  build: { chunkSizeWarningLimit: 3000 },
});
