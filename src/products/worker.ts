import { readFile, type Reply } from './read';

const post = (r: Reply | 'ready') => (self as unknown as { postMessage(r: Reply | 'ready'): void }).postMessage(r);
self.onmessage = async (e: MessageEvent<File>) => post(await readFile(e.data));
post('ready');
