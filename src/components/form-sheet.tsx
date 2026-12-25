import { useBlocker } from '@tanstack/react-router';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ConfirmDialog } from './confirm-dialog.tsx';
import { ErrorText } from './states.tsx';
import { Button } from './ui/button.tsx';
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from './ui/sheet.tsx';

/** Focuses the first error of a form. It is there after the next paint. */
export function focusFirstError(form: HTMLFormElement) {
  requestAnimationFrame(() =>
    setTimeout(() =>
      form.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(),
    ),
  );
}

/**
 * A form at the side, full screen on a phone. It asks before it drops what was
 * typed, also on "Back", and nothing closes it during a save.
 */
export function FormSheet({
  open,
  onClose,
  title,
  isDirty,
  isPending,
  canSave = true,
  onClosed,
  error,
  total,
  submit,
  onSubmit,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  isDirty: boolean;
  isPending: boolean;
  /** `false` turns off only the save button, and Enter with it. */
  canSave?: boolean;
  /** Runs after the sheet faded out, so a caller can unmount a form with fresh fields next time. */
  onClosed?: () => void;
  /** The refusal of the last save. */
  error?: string;
  /** Stays in view at the left of the buttons. */
  total?: ReactNode;
  /** A verb and an object, such as "Guardar clase". */
  submit: string;
  /** Takes `handleSubmit(save)`. Pass `shouldFocusError: false` to `useForm`. */
  onSubmit: (event: FormEvent<HTMLFormElement>) => unknown;
  children: ReactNode;
}) {
  const [isAsking, setIsAsking] = useState(false);
  const isGuarded = isDirty || isPending;
  const { status, proceed, reset } = useBlocker({
    shouldBlockFn: () => true,
    disabled: !open || !isGuarded,
    enableBeforeUnload: false,
    withResolver: true,
  });
  /** "Back" during a save does nothing. */
  useEffect(() => {
    if (status === 'blocked' && isPending) reset();
  }, [status, isPending, reset]);

  const leave = () => {
    if (isPending) return;
    if (isDirty) setIsAsking(true);
    else onClose();
  };
  return (
    <Sheet
      open={open}
      dismissible={!isGuarded}
      onDismissAttempt={leave}
      onOpenChangeComplete={(next) => !next && onClosed?.()}
      onOpenChange={(next, details) => {
        if (next) return;
        if (isGuarded) details.cancel();
        leave();
      }}
    >
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <form
          noValidate
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            await onSubmit(event);
            focusFirstError(form);
          }}
          className="flex min-h-0 grow flex-col"
        >
          <div className="flex grow flex-col gap-5 overflow-y-auto p-5 lg:px-7">
            {children}
          </div>
          <SheetFooter className="flex-wrap">
            {error && (
              <div className="basis-full">
                <ErrorText>{error}</ErrorText>
              </div>
            )}
            {total}
            <div className="ml-auto flex gap-3">
              <Button variant="outline" disabled={isPending} onClick={leave}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending || !canSave}>
                {submit}
              </Button>
            </div>
          </SheetFooter>
        </form>
        <ConfirmDialog
          open={isAsking || (status === 'blocked' && !isPending)}
          onClose={() => {
            setIsAsking(false);
            reset?.();
          }}
          title="¿Descartar los cambios?"
          confirm="Descartar cambios"
          cancel="Seguir editando"
          onConfirm={() => {
            setIsAsking(false);
            proceed?.();
            onClose();
          }}
        >
          Lo que escribiste no se guardó.
        </ConfirmDialog>
      </SheetContent>
    </Sheet>
  );
}
