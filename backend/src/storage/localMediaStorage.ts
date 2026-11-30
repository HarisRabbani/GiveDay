import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, promises as fs, statSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { config } from '../config.js';
import { ApiException } from '../support/apiException.js';
import { getLogger } from '../support/log.js';

const log = getLogger('LocalMediaStorage');

/**
 * Keys look like `ab/cd/abcdef...0123.jpg`, optionally with a `-thumb` suffix for the
 * generated thumbnail: hex only, two shard directories, nothing a caller could steer.
 */
const SAFE_KEY = /^[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{32}(-thumb)?\.[a-z0-9]{2,5}$/;

/**
 * Stores media in a configured local directory - the one storage implementation, behind a
 * deliberately narrow key-based interface so an object store could replace it without
 * touching callers.
 *
 * Storage keys are generated from random bytes, never from user input, and are validated
 * on every access so that a crafted key cannot escape the configured root.
 */
export class LocalMediaStorage {
  private readonly root: string;

  constructor(directory: string) {
    this.root = resolve(directory);
    mkdirSync(this.root, { recursive: true });
    log.info('Media storage root: {}', this.root);
  }

  /** Stores the bytes under a freshly generated key and returns that key. */
  async store(content: Buffer, extension: string): Promise<string> {
    const name = randomBytes(16).toString('hex');
    // Shard on the first four hex characters to keep directory sizes manageable.
    const key = `${name.slice(0, 2)}/${name.slice(2, 4)}/${name}.${normaliseExtension(extension)}`;
    await this.storeAt(key, content);
    return key;
  }

  /**
   * Stores content under a key derived from one this storage generated (the thumbnail
   * beside a full-size image). The key is validated exactly as on read.
   */
  async storeAt(storageKey: string, content: Buffer): Promise<void> {
    const target = this.resolve(storageKey);
    await fs.mkdir(dirname(target), { recursive: true });
    const temp = `${dirname(target)}${sep}upload-${randomBytes(8).toString('hex')}.tmp`;
    await fs.writeFile(temp, content);
    await fs.rename(temp, target);
  }

  async read(storageKey: string): Promise<Buffer | undefined> {
    const path = this.resolve(storageKey);
    try {
      return await fs.readFile(path);
    } catch {
      return undefined;
    }
  }

  size(storageKey: string): number | undefined {
    const path = this.resolve(storageKey);
    try {
      const stats = statSync(path);
      return stats.isFile() ? stats.size : undefined;
    } catch {
      return undefined;
    }
  }

  async delete(storageKey: string): Promise<void> {
    try {
      await fs.rm(this.resolve(storageKey), { force: true });
    } catch {
      log.warn('Unable to delete media object');
    }
  }

  exists(storageKey: string): boolean {
    const path = this.resolve(storageKey);
    return existsSync(path) && statSync(path).isFile();
  }

  /**
   * Resolves a key against the storage root, rejecting anything that is not a key this
   * class generated. This is the defence against path traversal.
   */
  private resolve(storageKey: string): string {
    if (!storageKey || !SAFE_KEY.test(storageKey)) {
      throw ApiException.badRequest('media.invalid_key', 'That media reference is not valid');
    }
    const resolved = resolve(this.root, storageKey);
    if (!resolved.startsWith(this.root + sep)) {
      throw ApiException.badRequest('media.invalid_key', 'That media reference is not valid');
    }
    return resolved;
  }
}

function normaliseExtension(extension: string | null | undefined): string {
  if (!extension) {
    return 'bin';
  }
  const lower = extension.toLowerCase().replace(/\./g, '');
  return /^[a-z0-9]{2,5}$/.test(lower) ? lower : 'bin';
}

let instance: LocalMediaStorage | undefined;

/** The storage rooted at the configured upload directory. */
export function mediaStorage(): LocalMediaStorage {
  instance ??= new LocalMediaStorage(config().storage.directory);
  return instance;
}

/** Forgets the storage instance so the next call re-reads the configuration (tests only). */
export function resetMediaStorage(): void {
  instance = undefined;
}
