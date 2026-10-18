import { cloneElement, isValidElement, useId, type ReactElement } from 'react';
import { Label } from './Label';

interface ControlProps {
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  'aria-required'?: boolean;
}

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  error?: string;
  description?: string;
  required?: boolean;
  children: ReactElement<ControlProps>;
}

/**
 * Wires a label, help text and error message to a single form control with the
 * correct `aria-describedby`/`aria-invalid`, so every form gets accessible error
 * association for free instead of each page reinventing it.
 */
export function FormField({ label, htmlFor, error, description, required, children }: FormFieldProps) {
  const generatedId = useId();
  const controlId = htmlFor ?? children.props.id ?? generatedId;
  const descriptionId = description ? `${controlId}-description` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [descriptionId, errorId].filter(Boolean).join(' ') || undefined;

  const control = isValidElement(children)
    ? cloneElement(children, {
        id: controlId,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
        // The real signal for assistive technology; the asterisk below is only visual.
        'aria-required': required ? true : undefined,
      })
    : children;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-0.5">
        <Label htmlFor={controlId}>{label}</Label>
        {required && (
          <span className="text-danger" aria-hidden="true">
            *
          </span>
        )}
      </div>
      {control}
      {description && (
        <p id={descriptionId} className="text-sm text-ink-subtle">
          {description}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
