import type { Drawing } from '../../core/model';
import { readCad } from './cad';
import { readIfc } from './ifc';
import { toDwg } from './toDwg';

/** Runs beside the page, because large files take some seconds. Packed into the program by the build, see vite.config.ts. */
export type Order = { data: ArrayBuffer; name: string; wasm: ArrayBuffer | null } | { dxf: string };
export type Reply = { drawings: Drawing[] } | { dwg: Uint8Array<ArrayBuffer> } | { error: string };

self.onmessage = async (e: MessageEvent<Order>) => {
  const post = (r: Reply) => (self as unknown as { postMessage(r: Reply): void }).postMessage(r);
  try {
    if ('dxf' in e.data) { post({ dwg: toDwg(e.data.dxf) }); return; }
    const { data, name, wasm } = e.data;
    post({ drawings: wasm ? await readIfc(data, name, URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }))) : readCad(data, name) });
  } catch (x) { post({ error: x instanceof Error ? x.message : String(x) }); }
};
