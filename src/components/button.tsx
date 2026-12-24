import type { ComponentProps } from 'react';
import { Spinner } from './spinner.tsx';

const colors = {
  primary: 'bg-primary-800 text-white',
  accent: 'bg-accent text-blackish-900',
};

export function PillButton({
  variant = 'primary',
  isLoading = false,
  className = '',
  children,
  ...props
}: ComponentProps<'button'> & {
  variant?: keyof typeof colors;
  isLoading?: boolean;
}) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || isLoading}
      className={`flex w-full justify-center rounded-lg p-3 enabled:hover:bg-primary-400 disabled:opacity-50 ${colors[variant]} ${className}`}
    >
      {isLoading ? <Spinner /> : children}
    </button>
  );
}

/** A button with only an icon. */
export const IconButton = ({
  label,
  ...props
}: ComponentProps<'button'> & { label: string }) => (
  <button
    type="button"
    aria-label={label}
    className="text-blackish-900 enabled:hover:text-primary-400 disabled:opacity-50"
    {...props}
  />
);
