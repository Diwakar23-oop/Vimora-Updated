import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export async function builtAssets() {
  const [template, manifest] = await Promise.all([
    readFile(new URL('../../client/dist/index.html', import.meta.url), 'utf8'),
    readFile(new URL('../../client/dist/manifest.json', import.meta.url), 'utf8'),
  ]);
  const assetVersion = createHash('sha256').update(template).update(manifest).digest('hex');
  return { template, assetVersion };
}
