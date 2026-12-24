import type { Drawing } from '../../core/model';
import { readCad } from './cad';
import { readIfc } from './ifc';

/** Runs beside the page, because large files take some seconds. Packed into the program by the build, see vite.config.ts. */
export interface Order { data: ArrayBuffer; name: string; wasm: ArrayBuffer | null }
export type Reply = { drawings: Drawing[] } | { error: string };

self.onmessage = async (e: MessageEvent<Order>) => {
  const { data, name, wasm } = e.data;
  const post = (r: Reply) => (self as unknown as { postMessage(r: Reply): void }).postMessage(r);
  try {
    post({ drawings: wasm ? await readIfc(data, name, URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }))) : readCad(data, name) });
  } catch (x) { post({ error: x instanceof Error ? x.message : String(x) }); }
};
