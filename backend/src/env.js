import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

for (const url of [new URL('../../.env', import.meta.url), new URL('../.env', import.meta.url)]) {
  dotenv.config({ path: fileURLToPath(url) });
}
