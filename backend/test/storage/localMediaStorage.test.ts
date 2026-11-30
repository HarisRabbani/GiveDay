import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalMediaStorage } from '../../src/storage/localMediaStorage.js';
import { ApiException } from '../../src/support/apiException.js';
import { setLogLevel } from '../../src/support/log.js';

/**
 * Filesystem safety for stored media. Storage keys are generated from random bytes and
 * validated against a strict pattern on every access, so nothing a caller supplies can
 * steer a read or a write outside the configured root.
 */
const KEY = /^[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{32}\.jpg$/;

describe('local media storage', () => {
  let root: string;
  let storage: LocalMediaStorage;

  beforeEach(() => {
    setLogLevel('WARN');
    root = mkdtempSync(join(tmpdir(), 'giveday-media-'));
    storage = new LocalMediaStorage(root);
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('round-trips stored content under a generated key', async () => {
    const content = Buffer.from('some bytes');
    const key = await storage.store(content, 'jpg');
    // The key is generated, sharded and carries nothing the caller supplied.
    expect(key).toMatch(KEY);
    expect(storage.exists(key)).toBe(true);
    expect(storage.size(key)).toBe(content.length);
    expect(await storage.read(key)).toEqual(content);
  });

  it('never collides two writes', async () => {
    const first = await storage.store(Buffer.from('a'), 'jpg');
    const second = await storage.store(Buffer.from('b'), 'jpg');
    expect(first).not.toBe(second);
  });

  it('writes a thumbnail beside its image under a derived key', async () => {
    const key = await storage.store(Buffer.from('full'), 'jpg');
    const thumbnailKey = key.replace('.jpg', '-thumb.jpg');
    await storage.storeAt(thumbnailKey, Buffer.from('thumb'));
    expect(storage.exists(thumbnailKey)).toBe(true);
    expect(storage.exists(key)).toBe(true);
  });

  it('does not let a crafted key escape the storage root', async () => {
    for (const hostile of [
      '../../../../etc/passwd',
      '..\\..\\windows\\system32\\config\\sam',
      'ab/cd/../../../../secret.txt',
      '/etc/passwd',
      'C:/Windows/win.ini',
      'ab/cd/%2e%2e%2f%2e%2e%2fsecret.jpg',
      'ab/cd/not-hex-at-all.jpg',
      '',
    ]) {
      await expect(storage.read(hostile), `reading ${hostile}`).rejects.toBeInstanceOf(ApiException);
      await expect(storage.storeAt(hostile, Buffer.from('x')), `writing ${hostile}`).rejects.toBeInstanceOf(ApiException);
    }
    await expect(storage.read(null as unknown as string)).rejects.toBeInstanceOf(ApiException);
    expect(existsSync(root)).toBe(true);
  });

  it('does not let a caller-supplied extension become part of a path', async () => {
    const key = await storage.store(Buffer.from('x'), '../../evil');
    expect(key).toMatch(/^[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{32}\.bin$/);
    expect(await storage.store(Buffer.from('x'), 'JPG')).toMatch(/\.jpg$/);
  });

  it('returns nothing for something never stored', async () => {
    const key = `ab/cd/${'0'.repeat(32)}.jpg`;
    expect(await storage.read(key)).toBeUndefined();
    expect(storage.exists(key)).toBe(false);
    expect(storage.size(key)).toBeUndefined();
  });

  it('deletes idempotently', async () => {
    const key = await storage.store(Buffer.from('x'), 'jpg');
    await storage.delete(key);
    expect(storage.exists(key)).toBe(false);
    await storage.delete(key);
  });

  it('leaves no temporary files behind after a write', async () => {
    await storage.store(Buffer.from('x'), 'jpg');
    const files = readdirSync(root, { recursive: true }).map(String);
    expect(files.some((file) => file.endsWith('.tmp'))).toBe(false);
  });
});
