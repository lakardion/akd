import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import type { inferRouterOutputs } from '@trpc/server';
import { Banknote, Pencil, Trash2, UserCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { fullName } from '../format.ts';
import type { AppRouter } from '../server/router/index.ts';
import { errorText, trpc } from '../trpc.ts';
import { ActionsMenu } from './actions-menu.tsx';
import { owes } from './charge-sheet.tsx';
import { ConfirmDialog } from './confirm-dialog.tsx';
import { TextField } from './fields.tsx';
import { FormSheet } from './form-sheet.tsx';
import { toast } from './ui/toast.tsx';

export type Student = inferRouterOutputs<AppRouter>['students']['list'][number];

const studentForm = z.object({
  lastName: z.string().trim().min(1, 'Escribí el apellido.'),
  name: z.string().trim().min(1, 'Escribí el nombre.'),
  university: z.string(),
  faculty: z.string(),
  course: z.string(),
});

const fields = [
  ['lastName', 'Apellido'],
  ['name', 'Nombre'],
  ['university', 'Universidad (opcional)'],
  ['faculty', 'Facultad (opcional)'],
  ['course', 'Carrera (opcional)'],
] as const;

/** The dialogs that the menu of a student can open. */
export type StudentDialog = 'charge' | 'edit' | 'delete';

/** The "⋯" menu of a student. The cobro, "Editar" and "Eliminar" open a dialog through `onOpen`. The page of the student has the cobro as a button, so `isPage` leaves it out. */
export function StudentMenu({
  student,
  isPage,
  onOpen,
}: {
  student: Student;
  isPage?: boolean;
  onOpen: (type: StudentDialog) => void;
}) {
  const { mutateAsync } = useMutation(trpc.students.active.mutationOptions());
  const name = fullName(student);

  /** The toast outlives the row, which a filter can take away. So this awaits the write and has no `onSuccess`. */
  async function setActive(isActive: boolean) {
    try {
      await mutateAsync({ id: student.id, isActive });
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
        ...(isPage
          ? []
          : [
              {
                label: owes(student) ? 'Cobrar deuda' : 'Registrar cobro',
                icon: <Banknote aria-hidden />,
                onSelect: () => onOpen('charge'),
              },
            ]),
        {
          label: 'Editar',
          icon: <Pencil aria-hidden />,
          onSelect: () => onOpen('edit'),
        },
        {
          label: student.isActive ? 'Desactivar' : 'Activar',
          icon: student.isActive ? (
            <UserX aria-hidden />
          ) : (
            <UserCheck aria-hidden />
          ),
          onSelect: () => void setActive(!student.isActive),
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
 * Adds a student, or edits `student`. It is open from its mount, and `onClose`
 * runs after it faded out. The caller renders it outside the rows, because a
 * write can take the row away.
 */
export function StudentSheet({
  student,
  onClose,
}: {
  student?: Student;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(true);
  const create = useMutation(trpc.students.create.mutationOptions());
  const edit = useMutation(trpc.students.edit.mutationOptions());
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(studentForm),
    shouldFocusError: false,
    defaultValues: {
      lastName: student?.lastName ?? '',
      name: student?.name ?? '',
      university: student?.university ?? '',
      faculty: student?.faculty ?? '',
      course: student?.course ?? '',
    },
  });
  const save = handleSubmit((values) => {
    const saved = fullName(values);
    if (student)
      edit.mutate(
        { id: student.id, ...values },
        {
          onSuccess: () => {
            setOpen(false);
            toast.success(`Guardaste los datos de ${saved}.`, {
              action: { label: 'Ver alumno', href: `/alumnos/${student.id}` },
            });
          },
        },
      );
    else
      create.mutate(values, {
        onSuccess: ({ id }) => {
          setOpen(false);
          toast.success(`Agregaste a ${saved}.`, {
            action: { label: 'Ver alumno', href: `/alumnos/${id}` },
          });
        },
      });
  });
  const isPending = create.isPending || edit.isPending;
  return (
    <FormSheet
      open={open}
      onClose={() => setOpen(false)}
      onClosed={onClose}
      title={student ? 'Editar alumno' : 'Agregar alumno'}
      isDirty={formState.isDirty}
      isPending={isPending}
      error={errorText(create.error ?? edit.error)}
      submit={isPending ? 'Guardando…' : 'Guardar alumno'}
      onSubmit={save}
    >
      {fields.map(([field, label]) => (
        <TextField
          key={field}
          label={label}
          error={formState.errors[field]?.message}
          {...register(field)}
        />
      ))}
    </FormSheet>
  );
}

/**
 * The step before a delete. It is open from its mount, and `onClose` runs
 * after it faded out. The caller renders it outside the rows, because the row
 * goes away before the dialog does. `onDeleted` leaves the page, which
 * unmounts the open dialog.
 */
export function DeleteStudent({
  student,
  onClose,
  onDeleted,
}: {
  student: Student;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const [open, setOpen] = useState(true);
  const remove = useMutation(trpc.students.delete.mutationOptions());
  const name = fullName(student);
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
        remove.isPending ? (
          'Eliminando…'
        ) : (
          <>
            <Trash2 aria-hidden />
            Eliminar alumno
          </>
        )
      }
      isPending={remove.isPending}
      error={errorText(remove.error)}
      onConfirm={() =>
        remove.mutate(
          { id: student.id },
          {
            onSuccess: () => {
              toast.success(`${name} ya no está entre los alumnos activos.`);
              if (onDeleted) onDeleted();
              else setOpen(false);
            },
          },
        )
      }
    >
      Si tiene pagos o clases, no se borra: queda inactivo.
    </ConfirmDialog>
  );
}
