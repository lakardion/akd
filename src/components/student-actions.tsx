import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import type { inferRouterOutputs } from '@trpc/server';
import { Banknote } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { fullName } from '../format.ts';
import type { AppRouter } from '../server/router/index.ts';
import { errorText, trpc } from '../trpc.ts';
import { ChargeSheet, owes } from './charge-sheet.tsx';
import { TextField } from './fields.tsx';
import { FormSheet } from './form-sheet.tsx';
import { DeletePerson, PersonMenu } from './person-actions.tsx';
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
  return (
    <PersonMenu
      person={student}
      main={
        isPage
          ? undefined
          : {
              label: owes(student) ? 'Cobrar deuda' : 'Registrar cobro',
              icon: <Banknote aria-hidden />,
              onSelect: () => onOpen('charge'),
            }
      }
      onActive={(isActive) => mutateAsync({ id: student.id, isActive })}
      onOpen={onOpen}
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
  const remove = useMutation(trpc.students.delete.mutationOptions());
  return (
    <DeletePerson
      person={student}
      kind="alumno"
      isPending={remove.isPending}
      error={remove.error}
      onDelete={(onSuccess) => remove.mutate({ id: student.id }, { onSuccess })}
      onClose={onClose}
      onDeleted={onDeleted}
    />
  );
}

/** The dialog that is open for a student. */
export type OpenStudentDialog = { type: StudentDialog; student: Student };

/** The open dialog of a student menu. The caller renders it outside the rows, because a write can take the row away. */
export function StudentDialogs({
  open,
  onClose,
}: {
  open: OpenStudentDialog;
  onClose: () => void;
}) {
  const { type, student } = open;
  if (type === 'charge')
    return (
      <ChargeSheet
        key={`charge-${student.id}`}
        student={student}
        onClose={onClose}
      />
    );
  if (type === 'edit')
    return (
      <StudentSheet
        key={`edit-${student.id}`}
        student={student}
        onClose={onClose}
      />
    );
  return (
    <DeleteStudent
      key={`delete-${student.id}`}
      student={student}
      onClose={onClose}
    />
  );
}
