'use client';

import * as React from 'react';
import * as ToastPrimitive from '@ui-sdk/react/toast';
import { cn } from 'cn';

import { ButtonLink } from '../button-link.tsx';
import { Button } from './button.tsx';
import {
  XIcon,
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  OctagonXIcon,
  Loader2Icon,
} from 'lucide-react';

const toast = ToastPrimitive.toast;
const createToaster = ToastPrimitive.createToaster;

function ToastRegion({
  className,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.ToastRegion>) {
  return (
    <ToastPrimitive.ToastRegion
      className={cn(
        'pointer-events-none fixed inset-x-4 top-16 bottom-auto z-50 m-0 mx-auto w-auto max-w-sm overflow-visible border-0 bg-transparent p-0 outline-none lg:top-auto lg:right-auto lg:bottom-4 lg:mx-0 lg:w-full',
        className,
      )}
      {...props}
    />
  );
}

function Toast({
  className,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.Toast>) {
  return (
    <ToastPrimitive.Toast
      className={cn(
        'group/toast pointer-events-auto absolute right-0 bottom-0 z-[calc(1000-var(--toast-index))] w-full origin-bottom rounded-lg bg-toast text-toast-foreground shadow-float -outline-offset-4 select-none [--ring:var(--toast-foreground)] in-data-[side=top]:top-0 in-data-[side=top]:bottom-auto in-data-[side=top]:origin-top',
        /** The stack grows away from the edge of the window: up from the bottom, down from the top. */
        '[--away:-1] [--gap:0.75rem] [--height:var(--toast-front-height,var(--toast-height))] [--peek:0.75rem] [--scale:calc(max(0,1-(var(--toast-index)*0.1)))] in-data-[side=top]:[--away:1]',
        '[--y:calc(var(--toast-index)*var(--peek)+(1-var(--scale))*var(--height))] data-expanded:[--scale:1] data-expanded:[--y:calc(var(--toast-offset,0px)+var(--toast-index)*var(--gap))]',
        'h-(--height) [transform:translate(var(--toast-swipe-x,0px),calc(var(--toast-swipe-y,0px)+var(--away)*var(--y)))_scale(var(--scale))] [transition:transform_200ms,opacity_200ms,height_150ms] data-expanded:h-(--toast-height) data-swiping:transition-none',
        "after:absolute after:top-full after:left-0 after:h-[calc(var(--gap)+1px)] after:w-full after:content-['']",
        'data-ending-style:opacity-0 data-starting-style:opacity-0',
        className,
      )}
      {...props}
    />
  );
}

function ToastContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="toast-content"
      className={cn(
        'flex h-full items-center gap-3 overflow-hidden py-2 pr-1 pl-4 group-not-data-front/toast:invisible group-data-expanded/toast:visible',
        className,
      )}
      {...props}
    />
  );
}

function ToastTitle({
  className,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.ToastTitle>) {
  return (
    <ToastPrimitive.ToastTitle
      className={cn('font-medium', className)}
      {...props}
    />
  );
}

function ToastDescription({
  className,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.ToastDescription>) {
  return (
    <ToastPrimitive.ToastDescription
      className={cn('text-sm', className)}
      {...props}
    />
  );
}

function ToastAction({
  className,
  render = <Button variant="link" size="sm" />,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.ToastAction>) {
  return (
    <ToastPrimitive.ToastAction
      render={render}
      className={cn('shrink-0', className)}
      {...props}
    />
  );
}

function ToastClose({
  className,
  children,
  render = <Button variant="ghost" size="icon-sm" />,
  ...props
}: React.ComponentProps<typeof ToastPrimitive.ToastClose>) {
  return (
    <ToastPrimitive.ToastClose
      aria-label="Cerrar aviso"
      render={render}
      className={cn('shrink-0 hover:bg-transparent', className)}
      {...props}
    >
      {children ?? <XIcon aria-hidden="true" />}
    </ToastPrimitive.ToastClose>
  );
}

function ToastIcon({ type }: { type: string | undefined }) {
  let icon: React.ReactNode = null;

  if (type === 'success') {
    icon = <CircleCheckIcon aria-hidden="true" />;
  }

  if (type === 'info') {
    icon = <InfoIcon aria-hidden="true" />;
  }

  if (type === 'warning') {
    icon = <TriangleAlertIcon aria-hidden="true" />;
  }

  if (type === 'error') {
    icon = <OctagonXIcon aria-hidden="true" />;
  }

  if (type === 'loading') {
    icon = <Loader2Icon className="animate-spin" aria-hidden="true" />;
  }

  if (!icon) {
    return null;
  }

  return (
    <span
      data-slot="toast-icon"
      className="shrink-0 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4"
    >
      {icon}
    </span>
  );
}

const desktop = '(min-width: 64rem)';
const onDesktopChange = (listener: () => void) => {
  const media = matchMedia(desktop);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
};

/** A toast can link to what was saved, with `action: { label, href }`. */
const actionLook = (href?: string) =>
  href ? <ButtonLink to={href} variant="link" size="sm" /> : undefined;

/** At the bottom left, or below the top bar of a phone, so that no toast covers the footer of a sheet. */
function Toaster({
  children,
  ...props
}: Omit<React.ComponentProps<typeof ToastPrimitive.ToastRegion>, 'children'> & {
  children?: React.ReactNode;
}) {
  const isDesktop = React.useSyncExternalStore(
    onDesktopChange,
    () => matchMedia(desktop).matches,
  );
  return (
    <>
      {children}
      <ToastRegion
        aria-label="Avisos"
        pendingAnnouncement="Cargando"
        side={isDesktop ? 'bottom' : 'top'}
        align="start"
        {...props}
      >
        {(toastItem) => (
          <Toast>
            <ToastContent>
              <ToastIcon type={toastItem.type} />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <ToastTitle />
                <ToastDescription />
              </div>
              <ToastAction render={actionLook(toastItem.action?.href)} />
              <ToastClose />
            </ToastContent>
          </Toast>
        )}
      </ToastRegion>
    </>
  );
}

export {
  Toaster,
  Toast,
  ToastAction,
  ToastClose,
  ToastContent,
  ToastDescription,
  ToastRegion,
  ToastTitle,
  createToaster,
  toast,
};
