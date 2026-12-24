import type { ReactNode } from 'react';
import { ErrorText } from './states.tsx';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from './ui/alert-dialog.tsx';

/** The step before a delete, an undo or a discard. The focus starts on `cancel`. */
export const ConfirmDialog = ({
  open,
  onClose,
  onClosed,
  title,
  children,
  confirm,
  cancel = 'Cancelar',
  onConfirm,
  isPending = false,
  error,
}: {
  open: boolean;
  onClose: () => void;
  /** Runs after the dialog faded out, so a caller can unmount it. */
  onClosed?: () => void;
  /** Names the subject, struck out with `<s>` when it goes away. */
  title: ReactNode;
  /** Says the result. */
  children: ReactNode;
  /** A verb and an object, with a trash icon for a delete. */
  confirm: ReactNode;
  cancel?: string;
  onConfirm: () => void;
  isPending?: boolean;
  error?: string;
}) => (
  <AlertDialog
    open={open}
    dismissible={!isPending}
    onOpenChange={(next) => !next && onClose()}
    onOpenChangeComplete={(next) => !next && onClosed?.()}
  >
    <AlertDialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
      <AlertDialogTitle className="min-w-0 break-words">
        {title}
      </AlertDialogTitle>
      <AlertDialogDescription>{children}</AlertDialogDescription>
      <ErrorText>{error}</ErrorText>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={isPending}>{cancel}</AlertDialogCancel>
        <AlertDialogAction
          variant="destructive"
          disabled={isPending}
          onClick={onConfirm}
        >
          {confirm}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);
