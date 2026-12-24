import { useId, type ComponentProps } from 'react';
import { inputClasses } from './input.tsx';
import { ValidationError } from './validation-error.tsx';

/** A native list with its label and its error. The children are the options. */
export function Select({
  label,
  error,
  ...props
}: ComponentProps<'select'> & { label: string; error?: string }) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id}>{label}</label>
      <select
        {...props}
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error && errorId}
        className={inputClasses}
      />
      <ValidationError id={errorId} message={error} />
    </div>
  );
}
