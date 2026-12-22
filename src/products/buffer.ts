import { Buffer } from 'buffer/';

// mdb-reader expects Node's Buffer as a global; browsers do not have one.
(globalThis as { Buffer?: unknown }).Buffer ??= Buffer;
export { Buffer };
