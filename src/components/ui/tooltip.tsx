import * as React from 'react';
import * as TooltipPrimitive from '@ui-sdk/react/tooltip';
import { cn } from 'cn';

function Tooltip({
  delay = 0,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Tooltip>) {
  return <TooltipPrimitive.Tooltip delay={delay} {...props} />;
}

function TooltipTrigger({
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.TooltipTrigger>) {
  return <TooltipPrimitive.TooltipTrigger {...props} />;
}

function TooltipContent({
  className,
  side = 'top',
  sideOffset = 4,
  align = 'center',
  alignOffset = 0,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof TooltipPrimitive.TooltipContent>,
  'children'
> & {
  children?: React.ReactNode;
}) {
  return (
    <TooltipPrimitive.TooltipContent
      side={side}
      sideOffset={sideOffset}
      align={align}
      alignOffset={alignOffset}
      className={cn(
        'w-fit max-w-xs rounded-lg bg-toast px-3 py-1.5 text-sm wrap-anywhere text-toast-foreground shadow-float duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0',
        className,
      )}
      {...props}
    >
      {children}
    </TooltipPrimitive.TooltipContent>
  );
}

export { Tooltip, TooltipContent, TooltipTrigger };
