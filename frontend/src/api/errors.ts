import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form';
import { ApiError } from './client';

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/**
 * Maps backend field errors (from a Problem Details body) onto React Hook Form fields,
 * so `<FormField>` error text and `aria-invalid` pick them up automatically. Field
 * errors with no matching form field fall back to a form-level `root` error.
 */
export function applyServerErrorsToForm<TFieldValues extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<TFieldValues>,
): void {
  if (!isApiError(error)) return;

  if (error.errors.length === 0) {
    setError('root' as FieldPath<TFieldValues>, { type: 'server', message: error.detail ?? error.message });
    return;
  }

  for (const fieldError of error.errors) {
    setError(fieldError.field as FieldPath<TFieldValues>, { type: 'server', message: fieldError.message });
  }
}
