import bcrypt from 'bcryptjs';
import { config } from '../config.js';

/**
 * BCrypt password hashing. Hashes written by the original application ($2a$) verify
 * unchanged, so existing accounts keep working.
 */

export async function encodePassword(raw: string): Promise<string> {
  return bcrypt.hash(raw, config().security.bcryptStrength);
}

export async function passwordMatches(raw: string, encoded: string | null | undefined): Promise<boolean> {
  if (!encoded) {
    return false;
  }
  try {
    return await bcrypt.compare(raw, encoded);
  } catch {
    return false;
  }
}
