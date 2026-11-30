import { MalformedRequestError, ValidationError, type FieldViolation } from '../support/apiException.js';
import { isValidDate, isValidTime, normaliseTime } from '../support/time.js';

/**
 * Request body binding and validation.
 *
 * Binding follows the lenient rules the original JSON mapper applied - unknown properties
 * are ignored, a missing primitive becomes 0 or false, a numeric string is accepted for a
 * number - and a value of the wrong shape fails the whole request as `malformed_request`.
 * Validation then reports every broken constraint with the same messages Bean Validation
 * produced, so the frontend's field-error mapping keeps working unchanged.
 */

type Check<T> = (value: T, path: string, issues: FieldViolation[]) => void;

const UUID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** Hibernate Validator's @Email, without the rarely used quoted local part. */
const EMAIL_LOCAL = /^[a-z0-9!#$%&'*+/=?^_`{|}~\u0080-￿-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~\u0080-￿-]+)*$/i;
const EMAIL_DOMAIN_LABEL = /^[a-z0-9\u0080-￿]([a-z0-9\u0080-￿-]{0,61}[a-z0-9\u0080-￿])?$/i;
const EMAIL_IP_DOMAIN = /^\[(\d{1,3}\.){3}\d{1,3}\]$/;

export function isWellFormedEmail(value: string): boolean {
  if (value.length === 0) {
    return true;
  }
  const at = value.lastIndexOf('@');
  if (at <= 0 || at === value.length - 1) {
    return false;
  }
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (local.length > 64 || domain.length > 255 || !EMAIL_LOCAL.test(local)) {
    return false;
  }
  if (EMAIL_IP_DOMAIN.test(domain)) {
    return true;
  }
  return domain.split('.').every((label) => EMAIL_DOMAIN_LABEL.test(label));
}

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

function describe(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function malformed(path: string, value: unknown, expected: string): never {
  throw new MalformedRequestError(`Field '${path || 'body'}' expected ${expected} but was ${describe(value)}`);
}

export abstract class Schema<T> {
  protected readonly checks: Check<T>[] = [];
  /** JSON Schema keywords describing this value, for the API description. */
  protected readonly meta: Record<string, unknown> = {};
  /** True when the value may not be absent (NotNull, NotBlank, NotEmpty). */
  required = false;

  /** This value as a JSON Schema fragment. */
  jsonSchema(): Record<string, unknown> {
    return { ...this.baseJsonSchema(), ...this.meta };
  }

  protected abstract baseJsonSchema(): Record<string, unknown>;

  /** Converts the raw JSON value, throwing MalformedRequestError on a shape mismatch. */
  protected abstract bind(value: unknown, path: string): T;

  /** Validates nested values (objects, collections) after binding. */
  protected validateNested(_value: T, _path: string, _issues: FieldViolation[]): void {}

  parse(value: unknown, path: string, issues: FieldViolation[]): T {
    const bound = this.bind(value, path);
    for (const check of this.checks) {
      check(bound, path, issues);
    }
    this.validateNested(bound, path, issues);
    return bound;
  }

  /** @NotNull */
  notNull(): this {
    this.required = true;
    this.checks.push((value, path, issues) => {
      if (value === null || value === undefined) {
        issues.push({ field: path, message: 'must not be null' });
      }
    });
    return this;
  }

  protected add(check: Check<T>): this {
    this.checks.push(check);
    return this;
  }
}

// ------------------------------------------------------------------ scalars

export class StringSchema extends Schema<string | null> {
  protected baseJsonSchema() {
    return { type: 'string' };
  }

  protected bind(value: unknown, path: string): string | null {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    return malformed(path, value, 'a string');
  }

  /** @NotBlank */
  notBlank(): this {
    this.required = true;
    this.meta.minLength = 1;
    return this.add((value, path, issues) => {
      if (value === null || value.trim() === '') {
        issues.push({ field: path, message: 'must not be blank' });
      }
    });
  }

  /** @NotEmpty */
  notEmpty(): this {
    this.required = true;
    this.meta.minLength = 1;
    return this.add((value, path, issues) => {
      if (value === null || value.length === 0) {
        issues.push({ field: path, message: 'must not be empty' });
      }
    });
  }

  /** @Size(min, max) */
  size(min: number, max: number): this {
    if (min > 0) this.meta.minLength = min;
    this.meta.maxLength = max;
    return this.add((value, path, issues) => {
      if (value !== null && (value.length < min || value.length > max)) {
        issues.push({ field: path, message: `size must be between ${min} and ${max}` });
      }
    });
  }

  /** @Size(max) */
  max(max: number): this {
    return this.size(0, max);
  }

  /** @Email */
  email(): this {
    this.meta.format = 'email';
    return this.add((value, path, issues) => {
      if (value !== null && !isWellFormedEmail(value)) {
        issues.push({ field: path, message: 'must be a well-formed email address' });
      }
    });
  }
}

abstract class NumberSchema<T extends number | null> extends Schema<T> {
  /** @Min */
  min(minimum: number): this {
    this.meta.minimum = minimum;
    return this.add((value, path, issues) => {
      if (value !== null && value < minimum) {
        issues.push({ field: path, message: `must be greater than or equal to ${minimum}` });
      }
    });
  }

  /** @Max */
  max(maximum: number): this {
    this.meta.maximum = maximum;
    return this.add((value, path, issues) => {
      if (value !== null && value > maximum) {
        issues.push({ field: path, message: `must be less than or equal to ${maximum}` });
      }
    });
  }
}

const INT_MIN = -2147483648;
const INT_MAX = 2147483647;

function bindInteger(value: unknown, path: string): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return malformed(path, value, 'an integer');
    const truncated = Math.trunc(value);
    if (truncated < INT_MIN || truncated > INT_MAX) return malformed(path, value, 'an integer');
    return truncated;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (text === '') return null;
    if (!/^[-+]?\d+$/.test(text)) return malformed(path, value, 'an integer');
    const parsed = Number(text);
    if (parsed < INT_MIN || parsed > INT_MAX) return malformed(path, value, 'an integer');
    return parsed;
  }
  return malformed(path, value, 'an integer');
}

/** A boxed Integer: absent or null stays null. */
export class IntegerSchema extends NumberSchema<number | null> {
  protected baseJsonSchema() {
    return { type: 'integer', format: 'int32', nullable: true };
  }

  protected bind(value: unknown, path: string): number | null {
    return bindInteger(value, path);
  }
}

/** A primitive int: absent or null becomes 0. */
export class IntSchema extends NumberSchema<number> {
  protected baseJsonSchema() {
    return { type: 'integer', format: 'int32' };
  }

  protected bind(value: unknown, path: string): number {
    return bindInteger(value, path) ?? 0;
  }
}

export class DecimalSchema extends NumberSchema<number | null> {
  protected baseJsonSchema() {
    return { type: 'number' };
  }

  protected bind(value: unknown, path: string): number | null {
    if (value === null || value === undefined) return null;
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : malformed(path, value, 'a number');
    }
    if (typeof value === 'string') {
      const text = value.trim();
      if (text === '') return null;
      if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(text)) return malformed(path, value, 'a number');
      return Number(text);
    }
    return malformed(path, value, 'a number');
  }

  /** @DecimalMin (inclusive) */
  decimalMin(minimum: string): this {
    this.meta.minimum = Number(minimum);
    return this.add((value, path, issues) => {
      if (value !== null && value < Number(minimum)) {
        issues.push({ field: path, message: `must be greater than or equal to ${minimum}` });
      }
    });
  }

  /** @DecimalMax (inclusive) */
  decimalMax(maximum: string): this {
    this.meta.maximum = Number(maximum);
    return this.add((value, path, issues) => {
      if (value !== null && value > Number(maximum)) {
        issues.push({ field: path, message: `must be less than or equal to ${maximum}` });
      }
    });
  }
}

function bindBoolean(value: unknown, path: string): boolean | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const text = value.trim();
    if (text === '') return null;
    if (text === 'true' || text === 'True' || text === 'TRUE') return true;
    if (text === 'false' || text === 'False' || text === 'FALSE') return false;
  }
  return malformed(path, value, 'a boolean');
}

/** A boxed Boolean: absent or null stays null. */
export class NullableBooleanSchema extends Schema<boolean | null> {
  protected baseJsonSchema() {
    return { type: 'boolean', nullable: true };
  }

  protected bind(value: unknown, path: string): boolean | null {
    return bindBoolean(value, path);
  }
}

/** A primitive boolean: absent or null becomes false. */
export class BooleanSchema extends Schema<boolean> {
  protected baseJsonSchema() {
    return { type: 'boolean' };
  }

  protected bind(value: unknown, path: string): boolean {
    return bindBoolean(value, path) ?? false;
  }
}

export class UuidSchema extends Schema<string | null> {
  protected baseJsonSchema() {
    return { type: 'string', format: 'uuid' };
  }

  protected bind(value: unknown, path: string): string | null {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string') {
      if (value === '') return null;
      if (isUuid(value)) return value.toLowerCase();
    }
    return malformed(path, value, 'a UUID');
  }
}

export class DateSchema extends Schema<string | null> {
  protected baseJsonSchema() {
    return { type: 'string', format: 'date' };
  }

  protected bind(value: unknown, path: string): string | null {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string') {
      if (value.trim() === '') return null;
      if (isValidDate(value)) return value;
    }
    return malformed(path, value, 'a date (yyyy-MM-dd)');
  }
}

export class TimeSchema extends Schema<string | null> {
  protected baseJsonSchema() {
    return { type: 'string', format: 'time', example: '10:00:00' };
  }

  protected bind(value: unknown, path: string): string | null {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string') {
      if (value.trim() === '') return null;
      if (isValidTime(value)) return normaliseTime(value);
    }
    return malformed(path, value, 'a time (HH:mm[:ss])');
  }
}

export class EnumSchema<E extends string> extends Schema<E | null> {
  constructor(private readonly values: readonly E[]) {
    super();
  }

  protected baseJsonSchema() {
    return { type: 'string', enum: [...this.values] };
  }

  protected bind(value: unknown, path: string): E | null {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string' && (this.values as readonly string[]).includes(value)) {
      return value as E;
    }
    return malformed(path, value, `one of ${this.values.join(', ')}`);
  }
}

// ------------------------------------------------------------------ composites

export class ListSchema<T> extends Schema<T[] | null> {
  constructor(
    private readonly element: Schema<T>,
    private readonly unique: boolean,
  ) {
    super();
  }

  protected baseJsonSchema() {
    return { type: 'array', items: this.element.jsonSchema(), ...(this.unique ? { uniqueItems: true } : {}) };
  }

  protected bind(value: unknown, path: string): T[] | null {
    if (value === null || value === undefined) return null;
    if (!Array.isArray(value)) return malformed(path, value, 'an array');
    return value as T[];
  }

  override parse(value: unknown, path: string, issues: FieldViolation[]): T[] | null {
    const raw = this.bind(value, path);
    let bound: T[] | null = null;
    if (raw !== null) {
      bound = [];
      raw.forEach((item, index) => {
        bound!.push(this.element.parse(item, `${path}[${index}]`, issues));
      });
      if (this.unique) {
        const seen = new Set<string>();
        bound = bound.filter((item) => {
          const key = JSON.stringify(item);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      }
    }
    for (const check of this.checks) {
      check(bound, path, issues);
    }
    return bound;
  }

  /** @NotEmpty */
  notEmpty(): this {
    this.required = true;
    this.meta.minItems = 1;
    return this.add((value, path, issues) => {
      if (value === null || value.length === 0) {
        issues.push({ field: path, message: 'must not be empty' });
      }
    });
  }
}

type Shape = Record<string, Schema<any>>;
export type Infer<S> = S extends Schema<infer T> ? T : never;
export type InferShape<S extends Shape> = { [K in keyof S]: Infer<S[K]> };

export class ObjectSchema<S extends Shape> extends Schema<InferShape<S> | null> {
  constructor(readonly shape: S) {
    super();
  }

  protected baseJsonSchema() {
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    for (const [key, schema] of Object.entries(this.shape)) {
      properties[key] = schema.jsonSchema();
      if (schema.required) required.push(key);
    }
    return { type: 'object', properties, ...(required.length > 0 ? { required } : {}) };
  }

  protected bind(value: unknown, path: string): InferShape<S> | null {
    if (value === null || value === undefined) return null;
    if (typeof value !== 'object' || Array.isArray(value)) return malformed(path, value, 'an object');
    return value as InferShape<S>;
  }

  override parse(value: unknown, path: string, issues: FieldViolation[]): InferShape<S> | null {
    const raw = this.bind(value, path) as Record<string, unknown> | null;
    let bound: InferShape<S> | null = null;
    if (raw !== null) {
      const result: Record<string, unknown> = {};
      // Bind every field first, so a shape error anywhere fails the request outright,
      // before any constraint is reported.
      const nestedIssues: FieldViolation[] = [];
      for (const [key, schema] of Object.entries(this.shape)) {
        result[key] = schema.parse(raw[key], path ? `${path}.${key}` : key, nestedIssues);
      }
      issues.push(...nestedIssues);
      bound = result as InferShape<S>;
    }
    for (const check of this.checks) {
      check(bound, path, issues);
    }
    return bound;
  }
}

export const v = {
  string: () => new StringSchema(),
  integer: () => new IntegerSchema(),
  int: () => new IntSchema(),
  decimal: () => new DecimalSchema(),
  boolean: () => new BooleanSchema(),
  nullableBoolean: () => new NullableBooleanSchema(),
  uuid: () => new UuidSchema(),
  date: () => new DateSchema(),
  time: () => new TimeSchema(),
  enumOf: <E extends string>(values: readonly E[]) => new EnumSchema<E>(values),
  list: <T>(element: Schema<T>) => new ListSchema<T>(element, false),
  set: <T>(element: Schema<T>) => new ListSchema<T>(element, true),
  object: <S extends Shape>(shape: S) => new ObjectSchema<S>(shape),
};

/**
 * Binds and validates a whole request body. Throws MalformedRequestError when the JSON
 * does not have the expected shape and ValidationError when constraints are broken.
 */
export function validateBody<S extends Shape>(schema: ObjectSchema<S>, body: unknown): InferShape<S> {
  if (body === null || body === undefined || typeof body !== 'object' || Array.isArray(body)) {
    throw new MalformedRequestError('The request body must be a JSON object');
  }
  const issues: FieldViolation[] = [];
  const bound = schema.parse(body, '', issues);
  if (issues.length > 0) {
    throw new ValidationError(issues);
  }
  return bound!;
}
