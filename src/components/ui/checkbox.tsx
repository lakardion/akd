import * as React from 'react';
import {
  CheckboxIndicator,
  Checkbox as CheckboxPrimitive,
} from '@ui-sdk/react/checkbox';
import { cn } from 'cn';

import { CheckIcon, MinusIcon } from 'lucide-react';

function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive>) {
  return (
    <CheckboxPrimitive
      className={cn(
        'peer group/checkbox relative flex size-5 shrink-0 items-center justify-center rounded-[2px] border border-input transition-colors group-has-disabled/field:opacity-50 group-has-[:focus-visible]/field-label:ring-0 group-has-[:focus-visible]/field-label:not-data-checked:border-input after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-indeterminate:border-foreground data-indeterminate:bg-foreground data-indeterminate:text-background dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 dark:data-indeterminate:bg-foreground data-checked:border-foreground data-checked:bg-foreground data-checked:text-background group-has-[:focus-visible]/field-label:data-checked:border-foreground dark:data-checked:bg-foreground',
        className,
      )}
      {...props}
    >
      <CheckboxIndicator className="grid place-content-center text-current transition-none [&>svg]:size-3.5">
        <CheckIcon
          aria-hidden
          className="group-data-indeterminate/checkbox:hidden"
        />
        <MinusIcon
          aria-hidden
          className="hidden group-data-indeterminate/checkbox:block"
        />
      </CheckboxIndicator>
    </CheckboxPrimitive>
  );
}

export { Checkbox };
