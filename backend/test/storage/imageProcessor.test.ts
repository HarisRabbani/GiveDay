import sharp from 'sharp';
import { beforeEach, describe, expect, it } from 'vitest';
import { setConfig } from '../../src/config.js';
import { detectFormat, processImage } from '../../src/storage/imageProcessor.js';
import { ApiException } from '../../src/support/apiException.js';
import { testConfig } from '../support/testApp.js';

/**
 * Upload protection. The format is decided by inspecting the bytes, never the filename or
 * the declared content type, and every accepted image is decoded and re-encoded - which is
 * what strips EXIF and guarantees that what gets stored really is an image rather than a
 * payload wearing an image extension.
 */
function configure(maxBytes: number, maxDimension: number, thumbnail: number): void {
  setConfig(
    testConfig({
      MAX_UPLOAD_BYTES: String(maxBytes),
      MAX_IMAGE_DIMENSION: String(maxDimension),
      THUMBNAIL_DIMENSION: String(thumbnail),
    }),
  );
}

/** A real raster image, generated rather than checked in as a fixture. */
async function image(format: 'jpeg' | 'png', width: number, height: number, withAlpha: boolean): Promise<Buffer> {
  const base = sharp({
    create: {
      width,
      height,
      channels: withAlpha ? 4 : 3,
      background: withAlpha ? { r: 20, g: 120, b: 110, alpha: 0.5 } : { r: 20, g: 120, b: 110 },
    },
  });
  return format === 'jpeg' ? base.jpeg().toBuffer() : base.png().toBuffer();
}

async function rejection(promise: Promise<unknown>): Promise<ApiException> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiException);
    return error as ApiException;
  }
  throw new Error('Expected the image to be refused');
}

describe('image processor', () => {
  beforeEach(() => configure(8 * 1024 * 1024, 2000, 480));

  it('accepts, re-encodes and thumbnails a real JPEG', async () => {
    const processed = await processImage(await image('jpeg', 800, 600, false));
    expect(processed.contentType).toBe('image/jpeg');
    expect(processed.extension).toBe('jpg');
    expect(processed.width).toBe(800);
    expect(processed.height).toBe(600);
    expect(processed.content.length).toBeGreaterThan(0);
    expect(processed.thumbnail.length).toBeGreaterThan(0);
    // The thumbnail really is smaller.
    expect(processed.thumbnail.length).toBeLessThan(processed.content.length);
  });

  it('keeps the alpha channel of a transparent PNG', async () => {
    const processed = await processImage(await image('png', 400, 400, true));
    expect(processed.contentType).toBe('image/png');
    expect(processed.extension).toBe('png');
  });

  it('refuses anything that is not an image, whatever it claims to be', async () => {
    const php = await rejection(processImage(Buffer.from("<?php system($_GET['c']); ?>")));
    expect(php.message).toContain('JPEG, PNG and WebP');
    await rejection(processImage(Buffer.from('#!/bin/sh\nrm -rf /\n')));
    // An SVG is a document, not a raster image, and can carry script.
    await rejection(processImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')));
    await rejection(processImage(Buffer.alloc(0)));
    await rejection(processImage(null));
  });

  it('refuses a payload wearing image magic bytes', async () => {
    // Starts like a JPEG but is not a decodable image.
    const spoofed = Buffer.alloc(256);
    spoofed[0] = 0xff;
    spoofed[1] = 0xd8;
    spoofed[2] = 0xff;
    Buffer.from("<?php system($_GET['c']); ?>").copy(spoofed, 16);
    expect((await rejection(processImage(spoofed))).message).toContain('could not be read');
  });

  it('refuses an oversized upload', async () => {
    configure(1024, 2000, 480);
    const error = await rejection(processImage(await image('jpeg', 800, 600, false)));
    expect(error.message).toContain('smaller than');
  });

  it('scales an oversized image down to the configured maximum', async () => {
    configure(8 * 1024 * 1024, 500, 100);
    const processed = await processImage(await image('jpeg', 2400, 1200, false));
    expect(processed.width).toBe(500);
    // Aspect ratio is preserved.
    expect(processed.height).toBe(250);
  });

  it('drops whatever metadata the original carried', async () => {
    const original = await image('jpeg', 300, 300, false);
    // A marker that would survive a straight byte copy but not a decode/re-encode cycle.
    const withTrailer = Buffer.concat([original, Buffer.from('GPS:51.5074,-0.1278'), Buffer.alloc(13)]);
    const processed = await processImage(withTrailer);
    expect(processed.content.toString('latin1')).not.toContain('GPS:51.5074');
  });

  it('detects the format from the leading bytes, not the extension', async () => {
    expect(detectFormat(await image('jpeg', 10, 10, false))).toBe('JPEG');
    expect(detectFormat(await image('png', 10, 10, false))).toBe('PNG');
    // RIFF....WEBP
    const webp = Buffer.alloc(16);
    webp.write('RIFF', 0, 'ascii');
    webp.write('WEBP', 8, 'ascii');
    expect(detectFormat(webp)).toBe('WEBP');
    expect(detectFormat(Buffer.from('not an image at all'))).toBeNull();
  });
});
