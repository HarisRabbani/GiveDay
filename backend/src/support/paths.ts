import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The backend package root, whether running from `src` (tsx) or `dist` (compiled). */
export const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function resourcePath(...segments: string[]): string {
  return resolve(PACKAGE_ROOT, 'resources', ...segments);
}

export const MIGRATIONS_DIR = resolve(PACKAGE_ROOT, 'db', 'migration');
