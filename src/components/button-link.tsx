import { createLink } from '@tanstack/react-router';
import type { VariantProps } from 'class-variance-authority';
import { cn } from 'cn';
import type { ComponentProps } from 'react';
import { buttonVariants } from './ui/button.tsx';

/** A router link with the look of a button. `Button` with `render` would give it the role of a button. */
export const ButtonLink = createLink(
  ({
    className,
    variant,
    size,
    ...props
  }: ComponentProps<'a'> & VariantProps<typeof buttonVariants>) => (
    <a
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  ),
);
