import { useBlocker } from '@tanstack/react-router';
import { useEffect, type ReactNode } from 'react';
import { ConfirmDialog } from './confirm-dialog.tsx';

/**
 * Stops each navigation, also "Back", while a form has a change or a save runs.
 * `isBlocked` says to ask. During a save "Back" does nothing.
 */
export function useLeaveCheck({
  isDirty,
  isPending,
  disabled = false,
}: {
  isDirty: boolean;
  isPending: boolean;
  disabled?: boolean;
}) {
  const { status, proceed, reset } = useBlocker({
    shouldBlockFn: () => true,
    disabled: disabled || !(isDirty || isPending),
    enableBeforeUnload: false,
    withResolver: true,
  });
  useEffect(() => {
    if (status === 'blocked' && isPending) reset();
  }, [status, isPending, reset]);
  return { isBlocked: status === 'blocked' && !isPending, proceed, reset };
}

/** The question before a form drops what was typed. */
export const DiscardDialog = ({
  open,
  onClose,
  onConfirm,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  children: ReactNode;
}) => (
  <ConfirmDialog
    open={open}
    onClose={onClose}
    title="¿Descartar los cambios?"
    confirm="Descartar cambios"
    cancel="Seguir editando"
    onConfirm={onConfirm}
  >
    {children}
  </ConfirmDialog>
);
