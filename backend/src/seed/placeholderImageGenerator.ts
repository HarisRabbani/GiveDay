import sharp from 'sharp';
import { javaHashCode, JavaRandom } from '../support/javaRandom.js';

/**
 * Draws simple placeholder imagery for the demo dataset.
 *
 * Generated locally rather than downloaded, so the demo has no dependency on external image
 * URLs that may disappear and brings in no third-party copyrighted content. Each image is a
 * soft two-tone gradient with a few translucent circles and the subject's initials, which
 * is enough to make cards and galleries look populated.
 */

/** Muted, marketplace-appropriate pairs. Deliberately not bright charity primaries. */
const PALETTES: [string, string][] = [
  ['#0f766e', '#0d9488'],
  ['#1e40af', '#3b82f6'],
  ['#57534e', '#8a8580'],
  ['#7c2d12', '#c2410c'],
  ['#14532d', '#228b45'],
  ['#4c1d95', '#7c3aed'],
];

/** Up to two initials from the label, so a card shows something recognisable. */
export function initialsOf(label: string | null): string {
  if (label === null || label.trim() === '') {
    return 'GD';
  }
  let initials = '';
  for (const word of label.trim().split(/\s+/)) {
    if (initials.length === 2) {
      break;
    }
    if (word !== '' && /\p{L}/u.test(word.charAt(0))) {
      initials += word.charAt(0).toUpperCase();
    }
  }
  return initials === '' ? 'GD' : initials;
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * @param seed a stable value (such as a title) so the same subject always gets the same
 *             picture across seeding runs
 */
export async function generatePlaceholder(label: string, seed: string | null, width: number, height: number): Promise<Buffer> {
  const hash = seed === null ? 0 : javaHashCode(seed);
  const random = new JavaRandom(hash);
  const palette = PALETTES[Math.abs(hash) % PALETTES.length];
  const circles: string[] = [];
  for (let index = 0; index < 4; index++) {
    const diameter = Math.trunc(width / 3) + random.nextInt(Math.max(1, Math.trunc(width / 3)));
    const x = random.nextInt(width) - Math.trunc(diameter / 2);
    const y = random.nextInt(height) - Math.trunc(diameter / 2);
    circles.push(
      `<circle cx="${x + diameter / 2}" cy="${y + diameter / 2}" r="${diameter / 2}" fill="#ffffff" fill-opacity="${(28 / 255).toFixed(4)}"/>`,
    );
  }
  const fontSize = Math.max(24, Math.trunc(height / 4));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${width}" y2="${height}">
      <stop offset="0" stop-color="${palette[0]}"/>
      <stop offset="1" stop-color="${palette[1]}"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#g)"/>
  ${circles.join('\n  ')}
  <text x="${width / 2}" y="${height / 2}" text-anchor="middle" dominant-baseline="central"
        font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-weight="bold" font-size="${fontSize}"
        fill="#ffffff" fill-opacity="${(220 / 255).toFixed(4)}">${escapeXml(initialsOf(label))}</text>
</svg>`;
  return sharp(Buffer.from(svg)).flatten({ background: palette[0] }).jpeg({ quality: 75 }).toBuffer();
}
