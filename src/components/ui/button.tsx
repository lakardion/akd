import * as React from 'react';
import { Button as ButtonPrimitive } from '@ui-sdk/react/button';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'cn';

/** Filled red is the one main action. A red line deletes. Filled ink is "Nuevo". */
const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-transparent font-semibold whitespace-nowrap select-none disabled:cursor-not-allowed disabled:border-dashed disabled:border-input disabled:bg-muted disabled:text-muted-foreground aria-disabled:cursor-not-allowed aria-disabled:border-dashed aria-disabled:border-input aria-disabled:bg-muted aria-disabled:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4.5",
  {
    variants: {
      variant: {
        default:
          'border-primary-edge bg-primary text-primary-foreground hover:bg-primary-hover',
        outline:
          'border-input bg-background hover:bg-muted aria-expanded:bg-muted',
        secondary: 'border-foreground bg-secondary text-secondary-foreground',
        ghost: 'hover:bg-muted aria-expanded:bg-muted',
        destructive:
          'border-2 border-destructive text-destructive hover:bg-destructive-wash',
        link: 'underline underline-offset-4',
      },
      size: {
        default: 'h-11 px-4 lg:h-10',
        sm: 'h-11 px-3 text-sm lg:h-8',
        icon: 'size-11 lg:size-10',
        'icon-sm': 'size-11 lg:size-8',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: React.ComponentProps<typeof ButtonPrimitive> &
  VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Button, buttonVariants };
