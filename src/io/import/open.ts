import type { Drawing } from '../../core/model';
import { code, wasm } from 'virtual:drawing-reader';
import type { Order, Reply } from './worker';

export type ImportError = 'kind' | 'zip' | 'damaged' | 'empty' | 'worker';
export class DrawingError extends Error { constructor(readonly code: ImportError, readonly detail = '') { super(code); } }

/** The readers and the DWG writer are large and rarely needed, so they are packed and only unpacked for the first file. */
async function unpack(text: string): Promise<ArrayBuffer> {
  const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
let source: Promise<string> | null = null;

async function ask(order: Order, pass: Transferable[]): Promise<Reply> {
  source ??= unpack(code).then((b) => URL.createObjectURL(new Blob([b], { type: 'text/javascript' })));
  const url = await source;
  return new Promise<Reply>((res) => {
    let w: Worker;
    try { w = new Worker(url); } catch { res({ error: 'worker' }); return; }
    w.onmessage = (e: MessageEvent<Reply>) => { w.terminate(); res(e.data); };
    w.onerror = (e) => { w.terminate(); res({ error: e.message || 'worker' }); };
    w.postMessage(order, pass);
  });
}

/** The same drawing as DWG. */
export async function dwgOf(dxf: string): Promise<Uint8Array<ArrayBuffer>> {
  const reply = await ask({ dxf }, []);
  if ('dwg' in reply) return reply.dwg;
  throw new Error('error' in reply ? reply.error : 'worker');
}

export async function openDrawing(file: File): Promise<Drawing[]> {
  const kind = /\.(dwg|dxf|ifc|ifczip)$/i.exec(file.name)?.[1]?.toLowerCase();
  if (!kind) throw new DrawingError('kind');
  if (kind === 'ifczip') throw new DrawingError('zip');
  const data = await file.arrayBuffer();
  const module = kind === 'ifc' ? await unpack(wasm) : null;
  const reply = await ask({ data, name: file.name, wasm: module }, [data, ...(module ? [module] : [])]);
  if ('error' in reply) throw new DrawingError(reply.error === 'worker' ? 'worker' : 'damaged', reply.error);
  if (!('drawings' in reply) || !reply.drawings.length) throw new DrawingError('empty');
  return reply.drawings;
}
