import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './client';
import { applyServerErrorsToForm, isApiError } from './errors';

/**
 * Every form in the application depends on this to show the server's objection next to the
 * field it concerns. When it silently drops an error the user sees a form that appears to
 * submit and then does nothing, which is the worst outcome available — so the cases below
 * are mostly about what happens when the server says something the form did not expect.
 */
describe('applyServerErrorsToForm', () => {
  it('puts a field error on the field it names', () => {
    const setError = vi.fn();
    const error = new ApiError({
      status: 422,
      code: 'validation_failed',
      detail: 'Some fields need attention',
      errors: [{ field: 'email', message: 'That address is already registered' }],
    });

    applyServerErrorsToForm(error, setError);

    expect(setError).toHaveBeenCalledWith('email', {
      type: 'server',
      message: 'That address is already registered',
    });
  });

  it('applies every field error, not just the first', () => {
    const setError = vi.fn();
    const error = new ApiError({
      status: 422,
      errors: [
        { field: 'partySize', message: 'Too many people' },
        { field: 'slotId', message: 'Choose a date' },
      ],
    });

    applyServerErrorsToForm(error, setError);

    expect(setError).toHaveBeenCalledTimes(2);
    expect(setError).toHaveBeenCalledWith(
      'partySize',
      expect.objectContaining({ message: 'Too many people' }),
    );
    expect(setError).toHaveBeenCalledWith('slotId', expect.objectContaining({ message: 'Choose a date' }));
  });

  it('still reports an error for a field the form does not have', () => {
    // The backend may validate something the form never renders. The message must still
    // reach React Hook Form: it is surfaced against that name rather than discarded, so the
    // failure cannot vanish silently.
    const setError = vi.fn();
    const error = new ApiError({
      status: 422,
      errors: [{ field: 'internalReference', message: 'Not acceptable' }],
    });

    applyServerErrorsToForm(error, setError);

    expect(setError).toHaveBeenCalledWith('internalReference', {
      type: 'server',
      message: 'Not acceptable',
    });
  });

  it('falls back to a form-level error when the server names no field', () => {
    const setError = vi.fn();
    const error = new ApiError({
      status: 409,
      code: 'booking.duplicate',
      detail: 'You already have a booking for this date',
    });

    applyServerErrorsToForm(error, setError);

    expect(setError).toHaveBeenCalledWith('root', {
      type: 'server',
      message: 'You already have a booking for this date',
    });
  });

  it('reports a server fault at form level rather than swallowing it', () => {
    const setError = vi.fn();
    applyServerErrorsToForm(new ApiError({ status: 500, title: 'Internal Server Error' }), setError);

    expect(setError).toHaveBeenCalledWith(
      'root',
      expect.objectContaining({ type: 'server', message: expect.any(String) }),
    );
  });

  it('ignores anything that is not an API error', () => {
    // A thrown TypeError or an aborted request is not the server objecting to the input, so
    // it must not be painted onto a field as though the user had done something wrong.
    const setError = vi.fn();

    applyServerErrorsToForm(new TypeError('Failed to fetch'), setError);
    applyServerErrorsToForm('something odd', setError);
    applyServerErrorsToForm(undefined, setError);

    expect(setError).not.toHaveBeenCalled();
  });
});

describe('isApiError', () => {
  it('recognises an API error and nothing else', () => {
    expect(isApiError(new ApiError({ status: 400 }))).toBe(true);
    expect(isApiError(new Error('plain'))).toBe(false);
    expect(isApiError({ status: 400 })).toBe(false);
    expect(isApiError(null)).toBe(false);
  });
});
