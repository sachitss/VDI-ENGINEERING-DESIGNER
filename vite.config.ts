import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import react from '@vitejs/plugin-react';
import { build, defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const noCrypto = path('./src/products/noCrypto.ts');

/** The readers for DWG, DXF and IFC as one packed worker: 6 MB of code become 1.4 MB in the page and cost nothing until a drawing is opened. */
function drawingReader(): Plugin {
  const id = '\0virtual:drawing-reader';
  return {
    name: 'drawing-reader',
    resolveId: (x) => (x === 'virtual:drawing-reader' ? id : undefined),
    async load(x) {
      if (x !== id) return;
      if (process.env.VITEST) return 'export const code = "", wasm = "";';
      const out = await build({ configFile: false, logLevel: 'warn', define: { 'import.meta.url': '""' }, build: { write: false, emptyOutDir: false, chunkSizeWarningLimit: 9000, /* The DXF reader finds its classes by their names. */ rolldownOptions: { output: { keepNames: true } }, lib: { entry: path('./src/io/import/worker.ts'), formats: ['iife'], name: 'reader' } } });
      const bundle = (Array.isArray(out) ? out[0]! : out) as { output: { type: string; code?: string }[] };
      const pack = (b: Buffer | string) => gzipSync(b, { level: 9 }).toString('base64');
      return `export const code = "${pack(bundle.output.find((c) => c.type === 'chunk')!.code!)}", wasm = "${pack(readFileSync(path('./node_modules/web-ifc/web-ifc.wasm')))}";`;
    },
  };
}

// One self-contained HTML file: it opens without a server and without network access.
export default defineConfig({
  plugins: [react(), drawingReader(), viteSingleFile()],
  resolve: { alias: { 'browserify-aes/browser.js': noCrypto, 'create-hash': noCrypto } },
  build: { chunkSizeWarningLimit: 6000 },
});
