/** The non-null entries of a list bound from JSON, which may contain explicit nulls. */
export function compact<T>(values: readonly (T | null | undefined)[] | null | undefined): T[] {
  return (values ?? []).filter((value): value is T => value !== null && value !== undefined);
}
