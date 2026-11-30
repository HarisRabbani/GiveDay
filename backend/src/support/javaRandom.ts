/**
 * Faithful ports of the few JDK routines the demo dataset depends on, so the same random
 * seed produces the same dataset the original application generated: java.util.Random's
 * 48-bit linear congruential generator, Collections.shuffle, String.hashCode, and
 * BigDecimal.valueOf(double).setScale(n, HALF_UP).
 */

const MULTIPLIER = 0x5deece66dn;
const ADDEND = 0xbn;
const MASK = (1n << 48n) - 1n;

export class JavaRandom {
  private seed: bigint;

  constructor(seed: bigint | number) {
    this.seed = (BigInt.asIntN(64, BigInt(seed)) ^ MULTIPLIER) & MASK;
  }

  private next(bits: number): number {
    this.seed = (this.seed * MULTIPLIER + ADDEND) & MASK;
    return Number(BigInt.asIntN(32, this.seed >> BigInt(48 - bits)));
  }

  nextInt(bound?: number): number {
    if (bound === undefined) {
      return this.next(32);
    }
    if (bound <= 0) {
      throw new RangeError('bound must be positive');
    }
    if ((bound & -bound) === bound) {
      return Number((BigInt(bound) * BigInt(this.next(31))) >> 31n);
    }
    let bits: number;
    let value: number;
    do {
      bits = this.next(31);
      value = bits % bound;
    } while (bits - value + (bound - 1) > 0x7fffffff);
    return value;
  }

  nextBoolean(): boolean {
    return this.next(1) !== 0;
  }

  nextDouble(): number {
    const high = BigInt(this.next(26));
    const low = BigInt(this.next(27));
    return Number((high << 27n) + low) * 2 ** -53;
  }
}

/** Collections.shuffle(list, random) for a random-access list. */
export function javaShuffle<T>(list: T[], random: JavaRandom): void {
  for (let i = list.length; i > 1; i--) {
    const j = random.nextInt(i);
    const swap = list[i - 1];
    list[i - 1] = list[j];
    list[j] = swap;
  }
}

/** String.hashCode(): a 32-bit signed polynomial hash over UTF-16 code units. */
export function javaHashCode(text: string): number {
  let hash = 0;
  for (let index = 0; index < text.length; index++) {
    hash = (Math.imul(hash, 31) + text.charCodeAt(index)) | 0;
  }
  return hash;
}

/**
 * BigDecimal.valueOf(value).setScale(scale, HALF_UP), returned as a number. valueOf works
 * from the shortest decimal representation of the double, which is what JavaScript's
 * number-to-string conversion also produces, so the rounding sees the same digits.
 */
export function roundHalfUp(value: number, scale: number): number {
  const text = value.toString();
  if (/e/i.test(text)) {
    return Number(value.toFixed(scale));
  }
  const negative = text.startsWith('-');
  const unsigned = negative ? text.slice(1) : text;
  const [whole, fraction = ''] = unsigned.split('.');
  if (fraction.length <= scale) {
    return value;
  }
  const kept = BigInt(whole + fraction.slice(0, scale));
  const roundUp = Number(fraction.charAt(scale)) >= 5;
  const rounded = (kept + (roundUp ? 1n : 0n)).toString().padStart(scale + 1, '0');
  const result = `${rounded.slice(0, rounded.length - scale)}.${rounded.slice(rounded.length - scale)}`;
  return Number(negative ? `-${result}` : result);
}
