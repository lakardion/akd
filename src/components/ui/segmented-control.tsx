import * as React from 'react';
import {
  SegmentedControlItem as SegmentedControlItemPrimitive,
  SegmentedControl as SegmentedControlPrimitive,
} from '@ui-sdk/react/segmented-control';
import { cn } from 'cn';

/** A short choice that is always in view. */
const SegmentedControl = ({
  className,
  ...props
}: React.ComponentProps<typeof SegmentedControlPrimitive>) => (
  <SegmentedControlPrimitive className={cn('flex', className)} {...props} />
);

const SegmentedControlItem = ({
  className,
  ...props
}: React.ComponentProps<typeof SegmentedControlItemPrimitive>) => (
  <SegmentedControlItemPrimitive
    className={cn(
      '-ml-px flex h-11 grow cursor-pointer items-center justify-center gap-2 border border-input px-3 font-medium whitespace-nowrap select-none first:ml-0 first:rounded-l-lg last:rounded-r-lg hover:bg-muted focus-visible:z-1 lg:h-10 data-checked:border-foreground data-checked:bg-foreground data-checked:font-semibold data-checked:text-background',
      className,
    )}
    {...props}
  />
);

export { SegmentedControl, SegmentedControlItem };
