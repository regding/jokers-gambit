import { readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const files = (await readdir(here))
  .filter((file) => file.endsWith('.test.js'))
  .sort();

for (const file of files) {
  await import(pathToFileURL(join(here, file)).href);
}
