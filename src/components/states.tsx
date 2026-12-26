import { cn } from 'cn';
import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './ui/button.tsx';

/** An error of a field, a refusal of the server or a failed load. */
export const ErrorText = ({
  id,
  children,
}: {
  id?: string;
  children?: ReactNode;
}) =>
  children ? (
    <p
      id={id}
      role="alert"
      className="flex items-start gap-1.5 text-sm font-medium text-destructive"
    >
      <CircleAlert aria-hidden className="mt-px size-4.5 shrink-0" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  ) : null;

/** A failed load. Put it above the old data when there is some. */
export const ErrorState = ({
  children,
  onRetry,
  isRetrying,
}: {
  children: ReactNode;
  onRetry: () => void;
  isRetrying?: boolean;
}) => (
  <div className="flex flex-wrap items-center gap-4 py-4">
    <ErrorText>{children}</ErrorText>
    <Button variant="outline" size="sm" disabled={isRetrying} onClick={onRetry}>
      Reintentar
    </Button>
  </div>
);

/** `action` adds the first one, clears the filters when nothing matches, or leads to this month. */
export const EmptyState = ({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) => (
  <div className="flex flex-col items-start gap-4 py-8">
    <p className="max-w-full wrap-anywhere text-muted-foreground">{children}</p>
    {action}
  </div>
);

/** Stands in for content that loads. A screen draws its shape with `Bone`. */
export const Skeleton = ({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) => (
  <div role="status" className={className}>
    <span className="sr-only">Cargando</span>
    {children}
  </div>
);

export const Bone = ({ className }: { className?: string }) => (
  <div aria-hidden className={cn('h-3.5 bg-skeleton', className)} />
);
