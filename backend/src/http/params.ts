import type { Request } from 'express';
import { InvalidParameterError, MissingParameterError } from '../support/apiException.js';
import { isValidDate, isValidTime, normaliseTime } from '../support/time.js';
import { isUuid } from './validation.js';

/**
 * Query-string conversion with the rules the original controllers had: an empty value
 * counts as absent, a list may be repeated (`?a=1&a=2`) or comma separated (`?a=1,2`),
 * and a value that cannot be converted is a 400 `invalid_parameter` naming the parameter.
 */

function rawValues(req: Request, name: string): string[] | undefined {
  const value = (req.query as Record<string, unknown>)[name];
  if (value === undefined) return undefined;
  if (Array.isArray(value)) return value.map(String);
  return [String(value)];
}

function single(req: Request, name: string): string | undefined {
  const values = rawValues(req, name);
  if (values === undefined) return undefined;
  // A repeated scalar parameter was joined with commas, as Spring did.
  const joined = values.join(',').trim();
  return joined === '' ? undefined : joined;
}

export function str(req: Request, name: string): string | null {
  const values = rawValues(req, name);
  if (values === undefined) return null;
  return values.join(',');
}

export function requiredStr(req: Request, name: string): string {
  const value = str(req, name);
  if (value === null) throw new MissingParameterError(name);
  return value;
}

function convertInt(name: string, text: string): number {
  if (!/^[-+]?\d+$/.test(text)) throw new InvalidParameterError(name);
  const parsed = Number(text);
  if (parsed < -2147483648 || parsed > 2147483647) throw new InvalidParameterError(name);
  return parsed;
}

export function int(req: Request, name: string): number | null {
  const text = single(req, name);
  return text === undefined ? null : convertInt(name, text);
}

export function intOr(req: Request, name: string, fallback: number): number {
  return int(req, name) ?? fallback;
}

export function decimal(req: Request, name: string): number | null {
  const text = single(req, name);
  if (text === undefined) return null;
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(text)) throw new InvalidParameterError(name);
  return Number(text);
}

const TRUE_VALUES = new Set(['true', 'on', 'yes', '1']);
const FALSE_VALUES = new Set(['false', 'off', 'no', '0']);

function convertBool(name: string, text: string): boolean {
  const lower = text.toLowerCase();
  if (TRUE_VALUES.has(lower)) return true;
  if (FALSE_VALUES.has(lower)) return false;
  throw new InvalidParameterError(name);
}

export function bool(req: Request, name: string): boolean | null {
  const text = single(req, name);
  return text === undefined ? null : convertBool(name, text);
}

export function boolOr(req: Request, name: string, fallback: boolean): boolean {
  return bool(req, name) ?? fallback;
}

function convertUuid(name: string, text: string): string {
  if (!isUuid(text)) throw new InvalidParameterError(name);
  return text.toLowerCase();
}

export function uuid(req: Request, name: string): string | null {
  const text = single(req, name);
  return text === undefined ? null : convertUuid(name, text);
}

export function requiredUuid(req: Request, name: string): string {
  const value = uuid(req, name);
  if (value === null) throw new MissingParameterError(name);
  return value;
}

export function date(req: Request, name: string): string | null {
  const text = single(req, name);
  if (text === undefined) return null;
  if (!isValidDate(text)) throw new InvalidParameterError(name);
  return text;
}

export function time(req: Request, name: string): string | null {
  const text = single(req, name);
  if (text === undefined) return null;
  // ISO time, optionally with an offset that a local time ignores.
  const withoutOffset = text.replace(/(Z|[+-]\d{2}:?\d{2})$/, '');
  if (!isValidTime(withoutOffset)) throw new InvalidParameterError(name);
  return normaliseTime(withoutOffset);
}

export function enumValue<E extends string>(req: Request, name: string, values: readonly E[]): E | null {
  const text = single(req, name);
  if (text === undefined) return null;
  if (!(values as readonly string[]).includes(text)) throw new InvalidParameterError(name);
  return text as E;
}

/** The raw elements of a list parameter: split on commas when given once, as-is when repeated. */
function listElements(req: Request, name: string): string[] | null {
  const values = rawValues(req, name);
  if (values === undefined) return null;
  const elements = values.length === 1 ? values[0].split(',') : values;
  return elements.map((element) => element.trim()).filter((element) => element !== '');
}

export function strList(req: Request, name: string): string[] | null {
  return listElements(req, name);
}

export function intList(req: Request, name: string): number[] | null {
  return listElements(req, name)?.map((element) => convertInt(name, element)) ?? null;
}

export function uuidList(req: Request, name: string): string[] | null {
  return listElements(req, name)?.map((element) => convertUuid(name, element)) ?? null;
}

export function enumList<E extends string>(req: Request, name: string, values: readonly E[]): E[] | null {
  return (
    listElements(req, name)?.map((element) => {
      if (!(values as readonly string[]).includes(element)) throw new InvalidParameterError(name);
      return element as E;
    }) ?? null
  );
}

/** Distinct, in first-seen order; null when the list is absent or empty. */
export function toSet<T>(values: T[] | null): T[] | null {
  if (values === null || values.length === 0) return null;
  return [...new Set(values)];
}

/** A uuid path variable. */
export function pathUuid(req: Request, name: string): string {
  const value = req.params[name];
  if (typeof value !== 'string' || !isUuid(value)) {
    throw new InvalidParameterError(name);
  }
  return value.toLowerCase();
}

export function pathStr(req: Request, name: string): string {
  return String(req.params[name]);
}

export interface Paging {
  page: number;
  pageSize: number;
}

/**
 * The page and size every collection endpoint accepts, with the size clamped to the
 * configured maximum and defaulted when absent.
 */
export function paging(req: Request, defaultPageSize: number, maxPageSize: number): Paging {
  const page = intOr(req, 'page', 0);
  const requested = int(req, 'pageSize') ?? defaultPageSize;
  return {
    page: Math.max(0, page),
    pageSize: Math.max(1, Math.min(requested, maxPageSize)),
  };
}
