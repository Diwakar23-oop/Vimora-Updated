import { cp, rm } from 'node:fs/promises';

const source = new URL('../../client/dist/assets/', import.meta.url);
const target = new URL('../../public/assets/', import.meta.url);
await rm(target, { recursive: true, force: true });
await cp(source, target, { recursive: true });
