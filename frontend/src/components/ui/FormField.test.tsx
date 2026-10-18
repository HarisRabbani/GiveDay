import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FormField } from './FormField';
import { Input } from './Input';

describe('FormField', () => {
  it('associates the label with the control', () => {
    render(
      <FormField label="Email address">
        <Input type="email" />
      </FormField>,
    );

    expect(screen.getByLabelText('Email address')).toBeInTheDocument();
  });

  it('links an error message via aria-describedby and marks the control invalid', () => {
    render(
      <FormField label="Email address" error="Enter a valid email address">
        <Input type="email" />
      </FormField>,
    );

    const input = screen.getByLabelText('Email address');
    const error = screen.getByRole('alert');

    expect(error).toHaveTextContent('Enter a valid email address');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input.getAttribute('aria-describedby')).toContain(error.id);
  });

  it('links description text via aria-describedby when there is no error', () => {
    render(
      <FormField label="Email address" description="We'll only use this to contact you.">
        <Input type="email" />
      </FormField>,
    );

    const input = screen.getByLabelText('Email address');
    const description = screen.getByText("We'll only use this to contact you.");

    expect(input.getAttribute('aria-describedby')).toBe(description.id);
    expect(input).not.toHaveAttribute('aria-invalid');
  });
});
