import { cp, mkdir, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const frontendDist = resolve(root, '..', 'frontend', 'dist');
const publicDir = resolve(root, 'public');
await rm(publicDir, { recursive: true, force: true });
await mkdir(dirname(publicDir), { recursive: true });
await cp(frontendDist, publicDir, { recursive: true });
