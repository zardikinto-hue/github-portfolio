import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scripts = dirname(fileURLToPath(import.meta.url));
const files = (await readdir(scripts, { withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name.endsWith('.test.mjs'))
  .map((entry) => join(scripts, entry.name)).sort();
if (!files.length) throw new Error('No Node test files found.');
const result = spawnSync(process.execPath, ['--test', ...files], { cwd: resolve(scripts, '..'), stdio: 'inherit' });
process.exitCode = result.status ?? 1;
