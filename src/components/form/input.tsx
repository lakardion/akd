import { useId, type ComponentProps } from 'react';
import { ValidationError } from './validation-error.tsx';

export const inputClasses =
  'w-full rounded-md bg-secondary-100 px-3 py-1 text-black placeholder:text-slate-500 focus:ring-2 focus:ring-blackish-900 focus:outline-none aria-invalid:ring-2 aria-invalid:ring-red-300 aria-invalid:focus:ring-red-500';

/** A text field with its label and its error. */
export function Input({
  label,
  error,
  ...props
}: ComponentProps<'input'> & { label: string; error?: string }) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id}>{label}</label>
      <input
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
