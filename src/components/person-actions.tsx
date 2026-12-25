import { Pencil, Trash2, UserCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import { fullName } from '../format.ts';
import { errorText } from '../trpc.ts';
import { ActionsMenu, type Action } from './actions-menu.tsx';
import { ConfirmDialog } from './confirm-dialog.tsx';
import { toast } from './ui/toast.tsx';

type Person = { name: string; lastName: string };

const plurals = { alumno: 'alumnos', profesor: 'profesores' };

/** The "⋯" menu of a student or a teacher. `main` comes first. "Editar" and "Eliminar" open a dialog through `onOpen`. */
export function PersonMenu({
  person,
  main,
  onActive,
  onOpen,
}: {
  person: Person & { isActive: boolean };
  main?: Action;
  onActive: (isActive: boolean) => Promise<unknown>;
  onOpen: (type: 'edit' | 'delete') => void;
}) {
  const name = fullName(person);

  /** The toast outlives the row, which a filter can take away. So this awaits the write and has no `onSuccess`. */
  async function setActive(isActive: boolean) {
    try {
      await onActive(isActive);
    } catch (error) {
      toast.error(errorText(error) ?? '', { duration: Infinity });
      return;
    }
    toast.success(`${isActive ? 'Activaste' : 'Desactivaste'} a ${name}.`, {
      duration: 10_000,
      action: { label: 'Deshacer', onAction: () => setActive(!isActive) },
    });
  }

  return (
    <ActionsMenu
      label={`Acciones de ${name}`}
      actions={[
        ...(main ? [main] : []),
        {
          label: 'Editar',
          icon: <Pencil aria-hidden />,
          onSelect: () => onOpen('edit'),
        },
        {
          label: person.isActive ? 'Desactivar' : 'Activar',
          icon: person.isActive ? (
            <UserX aria-hidden />
          ) : (
            <UserCheck aria-hidden />
          ),
          onSelect: () => void setActive(!person.isActive),
        },
        {
          label: 'Eliminar',
          icon: <Trash2 aria-hidden />,
          destructive: true,
          onSelect: () => onOpen('delete'),
        },
      ]}
    />
  );
}

/**
 * The step before a delete. It is open from its mount, and `onClose` runs
 * after it faded out. The caller renders it outside the rows, because the row
 * goes away before the dialog does. `onDeleted` leaves the page, which
 * unmounts the open dialog.
 */
export function DeletePerson({
  person,
  kind,
  isPending,
  error,
  onDelete,
  onClose,
  onDeleted,
}: {
  person: Person;
  kind: keyof typeof plurals;
  isPending: boolean;
  error: unknown;
  onDelete: (onSuccess: () => void) => void;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const [open, setOpen] = useState(true);
  const name = fullName(person);
  return (
    <ConfirmDialog
      open={open}
      onClose={() => setOpen(false)}
      onClosed={onClose}
      title={
        <>
          ¿Eliminar a <s>{name}</s>?
        </>
      }
      confirm={
        isPending ? (
          'Eliminando…'
        ) : (
          <>
            <Trash2 aria-hidden />
            Eliminar {kind}
          </>
        )
      }
      isPending={isPending}
      error={errorText(error)}
      onConfirm={() =>
        onDelete(() => {
          toast.success(
            `${name} ya no está entre los ${plurals[kind]} activos.`,
          );
          if (onDeleted) onDeleted();
          else setOpen(false);
        })
      }
    >
      Si tiene pagos o clases, no se borra: queda inactivo.
    </ConfirmDialog>
  );
}
