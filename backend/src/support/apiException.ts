/**
 * An error that maps onto a deliberate HTTP response. Anything thrown that is not an
 * `ApiException` is treated as an internal error and reported without detail.
 */
export class ApiException extends Error {
  readonly status: number;
  /** Stable, machine-readable error code such as `booking.slot_full`. */
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiException';
    this.status = status;
    this.code = code;
  }

  static notFound(what: string): ApiException {
    return new ApiException(404, 'not_found', `${what} was not found`);
  }

  static forbidden(message: string): ApiException {
    return new ApiException(403, 'forbidden', message);
  }

  static conflict(code: string, message: string): ApiException {
    return new ApiException(409, code, message);
  }

  static badRequest(code: string, message: string): ApiException {
    return new ApiException(400, code, message);
  }

  static unprocessable(code: string, message: string): ApiException {
    return new ApiException(422, code, message);
  }

  static tooManyRequests(message: string): ApiException {
    return new ApiException(429, 'rate_limited', message);
  }

  static unauthenticated(): ApiException {
    return new ApiException(401, 'unauthenticated', 'Authentication is required');
  }
}

/** A row changed underneath an update; reported as 409 `concurrent_modification`. */
export class OptimisticLockError extends Error {
  constructor(table: string) {
    super(`Row in ${table} was updated or deleted by another transaction`);
    this.name = 'OptimisticLockError';
  }
}

/** One invalid field, in the shape the frontend form layer consumes. */
export interface FieldViolation {
  field: string;
  message: string;
}

/** Bean-validation style failure: 400 `validation_failed` with an `errors` array. */
export class ValidationError extends Error {
  readonly violations: FieldViolation[];

  constructor(violations: FieldViolation[]) {
    super('The submitted values are not valid');
    this.name = 'ValidationError';
    this.violations = violations;
  }
}

/** The request body could not be read as the expected shape: 400 `malformed_request`. */
export class MalformedRequestError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'MalformedRequestError';
  }
}

/** A query or path parameter had the wrong format: 400 `invalid_parameter`. */
export class InvalidParameterError extends Error {
  readonly parameter: string;

  constructor(parameter: string) {
    super(`Parameter ${parameter} has an unexpected format`);
    this.name = 'InvalidParameterError';
    this.parameter = parameter;
  }
}

/** A required query parameter is missing: 400 `missing_parameter`. */
export class MissingParameterError extends Error {
  readonly parameter: string;

  constructor(parameter: string) {
    super(`Parameter ${parameter} is required`);
    this.name = 'MissingParameterError';
    this.parameter = parameter;
  }
}

/** The body was sent in a content type this endpoint cannot read: 415. */
export class UnsupportedMediaTypeError extends Error {
  constructor() {
    super('Unsupported media type');
    this.name = 'UnsupportedMediaTypeError';
  }
}

/** An upload exceeded the configured maximum: 413 `upload_too_large`. */
export class UploadTooLargeError extends Error {
  constructor() {
    super('Upload too large');
    this.name = 'UploadTooLargeError';
  }
}
