import busboy from 'busboy';
import type { Request } from 'express';
import { config } from '../config.js';
import { MalformedRequestError, UnsupportedMediaTypeError, UploadTooLargeError } from '../support/apiException.js';

export interface UploadedFile {
  originalFilename: string | null;
  content: Buffer;
}

/**
 * Reads the single file part named `fieldName` from a multipart/form-data request, held in
 * memory. Anything larger than the configured per-file or per-request limit is refused as
 * 413 `upload_too_large`; other parts are drained and ignored.
 */
export function readUploadedFile(req: Request, fieldName: string): Promise<UploadedFile | null> {
  const contentType = req.headers['content-type'] ?? '';
  if (!/^multipart\/form-data/i.test(contentType)) {
    return Promise.reject(new UnsupportedMediaTypeError());
  }
  const declaredLength = Number(req.headers['content-length'] ?? 0);
  const limits = config().upload;
  if (declaredLength > limits.maxRequestSizeBytes) {
    req.resume();
    return Promise.reject(new UploadTooLargeError());
  }
  return new Promise((resolve, reject) => {
    let parser: busboy.Busboy;
    try {
      parser = busboy({
        headers: req.headers,
        limits: { fileSize: limits.maxFileSizeBytes, files: 10, fields: 50, fieldSize: 64 * 1024, parts: 60 },
      });
    } catch {
      reject(new MalformedRequestError('Malformed multipart request'));
      return;
    }
    let found: UploadedFile | null = null;
    let failure: Error | null = null;
    let received = 0;
    parser.on('file', (name, stream, info) => {
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => {
        received += chunk.length;
        if (received > limits.maxRequestSizeBytes) {
          failure ??= new UploadTooLargeError();
        }
        if (name === fieldName && found === null) {
          chunks.push(chunk);
        }
      });
      stream.on('limit', () => {
        failure ??= new UploadTooLargeError();
      });
      stream.on('end', () => {
        if (name === fieldName && found === null && failure === null) {
          found = { originalFilename: info.filename ?? null, content: Buffer.concat(chunks) };
        }
      });
    });
    parser.on('error', () => {
      reject(failure ?? new MalformedRequestError('Malformed multipart request'));
    });
    parser.on('close', () => {
      if (failure) {
        reject(failure);
      } else {
        resolve(found);
      }
    });
    req.pipe(parser);
  });
}
