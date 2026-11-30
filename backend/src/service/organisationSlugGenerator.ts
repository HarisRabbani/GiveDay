import { exists } from '../db/db.js';

/**
 * Turns an organisation name into a URL-safe, unique slug. Collisions are resolved by
 * appending `-2`, `-3` and so on until a free slug is found.
 */
export async function generateSlug(name: string): Promise<string> {
  const base = slugify(name);
  let candidate = base;
  let suffix = 2;
  while (await exists('select 1 from organisation where slug = $1', [candidate])) {
    candidate = `${base}-${suffix}`;
    suffix++;
  }
  return candidate;
}

export function slugify(name: string): string {
  const trimmed = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return trimmed.trim() === '' ? 'organisation' : trimmed;
}
