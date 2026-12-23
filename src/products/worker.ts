import { readFile, type Order, type Reply } from './read';

const post = (r: Reply | 'ready') => (self as unknown as { postMessage(r: Reply | 'ready'): void }).postMessage(r);
self.onmessage = async (e: MessageEvent<Order>) => post(await readFile(e.data));
post('ready');
