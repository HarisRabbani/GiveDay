import sharp, { type OutputInfo } from 'sharp';
import { config } from '../config.js';
import { ApiException } from '../support/apiException.js';

/**
 * Validates and normalises uploaded images.
 *
 * The file extension and the browser-supplied content type are both ignored for security
 * decisions. The format is determined by inspecting the actual bytes, and every accepted
 * image is fully decoded and re-encoded. Re-encoding is what removes EXIF and any other
 * embedded metadata, and it also guarantees that whatever is stored really is an image
 * rather than a payload wearing an image extension.
 */

export type DetectedFormat = 'JPEG' | 'PNG' | 'WEBP';

export interface ProcessedImage {
  content: Buffer;
  thumbnail: Buffer;
  contentType: string;
  extension: string;
  width: number;
  height: number;
}

/** Identifies the format from the leading bytes. Nothing about the request is trusted. */
export function detectFormat(bytes: Buffer): DetectedFormat | null {
  if (bytes.length < 12) {
    return null;
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'JPEG';
  }
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'PNG';
  }
  // RIFF....WEBP
  if (
    bytes.toString('latin1', 0, 4) === 'RIFF' &&
    bytes.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return 'WEBP';
  }
  return null;
}

function unreadable(): ApiException {
  return ApiException.badRequest('media.unreadable', 'That image could not be read');
}

/** The dimensions that fit inside `maxDimension`, rounded as the original resize did. */
export function fitWithin(width: number, height: number, maxDimension: number): { width: number; height: number } {
  if (width <= maxDimension && height <= maxDimension) {
    return { width, height };
  }
  const scale = Math.min(maxDimension / width, maxDimension / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export async function processImage(input: Buffer | null | undefined): Promise<ProcessedImage> {
  const settings = config().storage;
  if (!input || input.length === 0) {
    throw ApiException.badRequest('media.empty', 'The uploaded file is empty');
  }
  if (input.length > settings.maxFileSizeBytes) {
    throw ApiException.badRequest(
      'media.too_large',
      `The image must be smaller than ${Math.floor(settings.maxFileSizeBytes / (1024 * 1024))}MB`,
    );
  }
  const format = detectFormat(input);
  if (format === null) {
    throw ApiException.badRequest('media.unsupported_format', 'Only JPEG, PNG and WebP images are accepted');
  }

  let decoded: { data: Buffer; info: OutputInfo };
  let hasAlpha: boolean;
  try {
    // Decode fully, with orientation applied, into raw pixels: nothing embedded in the
    // original file survives this step.
    const image = sharp(input, { failOn: 'error' }).rotate();
    const metadata = await sharp(input).metadata();
    hasAlpha = metadata.hasAlpha === true;
    decoded = await image.raw().toBuffer({ resolveWithObject: true });
  } catch {
    throw unreadable();
  }
  const { width, height, channels } = decoded.info;
  if (width < 1 || height < 1) {
    throw unreadable();
  }

  // PNG is preserved for images that may rely on transparency; everything else is written
  // as JPEG, which keeps stored files small.
  const keepAlpha = format === 'PNG' && hasAlpha;
  const bounded = fitWithin(width, height, settings.maxImageDimension);
  const thumb = fitWithin(bounded.width, bounded.height, settings.thumbnailDimension);

  const encode = async (target: { width: number; height: number }): Promise<Buffer> => {
    let pipeline = sharp(decoded.data, { raw: { width, height, channels } });
    if (target.width !== width || target.height !== height) {
      pipeline = pipeline.resize(target.width, target.height, { fit: 'fill' });
    }
    if (keepAlpha) {
      return pipeline.png().toBuffer();
    }
    // JPEG cannot carry an alpha channel; flatten onto white.
    return pipeline.flatten({ background: '#ffffff' }).jpeg({ quality: 75 }).toBuffer();
  };

  try {
    const content = await encode(bounded);
    const thumbnail = await encode(thumb);
    return {
      content,
      thumbnail,
      contentType: keepAlpha ? 'image/png' : 'image/jpeg',
      extension: keepAlpha ? 'png' : 'jpg',
      width: bounded.width,
      height: bounded.height,
    };
  } catch {
    throw ApiException.badRequest('media.unsupported_format', 'That image could not be processed');
  }
}
