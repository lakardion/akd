import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { inferRouterOutputs } from '@trpc/server';
import { Banknote } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { fullName } from '../format.ts';
import type { AppRouter } from '../server/router/index.ts';
import { errorText, trpc } from '../trpc.ts';
import { TextField } from './fields.tsx';
import { FormSheet } from './form-sheet.tsx';
import { DeletePerson, PersonMenu } from './person-actions.tsx';
import { toast } from './ui/toast.tsx';

export type Teacher = inferRouterOutputs<AppRouter>['teachers']['list'][number];

/** Whether the teacher is owed for a class, given or coming. */
export const hasUnpaid = (teacher: Teacher) =>
  teacher.givenClasses + teacher.comingClasses > 0;

/** Why a teacher cannot be paid, or `undefined` when one can. */
export const unpaidReason = (teacher: Teacher) =>
  hasUnpaid(teacher) ? undefined : 'No tiene clases sin pagar.';

const teacherForm = z.object({
  lastName: z.string().trim().min(1, 'Escribí el apellido.'),
  name: z.string().trim().min(1, 'Escribí el nombre.'),
});

const fields = [
  ['lastName', 'Apellido'],
  ['name', 'Nombre'],
] as const;

/** The dialogs that the menu of a teacher can open. */
export type TeacherDialog = 'edit' | 'delete';

/** The "⋯" menu of a teacher. "Registrar pago" opens the payment page, so the page of the teacher has `isPage` and leaves it out. "Editar" and "Eliminar" open a dialog through `onOpen`. */
export function TeacherMenu({
  teacher,
  isPage,
  onOpen,
}: {
  teacher: Teacher;
  isPage?: boolean;
  onOpen: (type: TeacherDialog) => void;
}) {
  const { mutateAsync } = useMutation(trpc.teachers.active.mutationOptions());
  const navigate = useNavigate();
  return (
    <PersonMenu
      person={teacher}
      main={
        isPage
          ? undefined
          : {
              label: 'Registrar pago',
              icon: <Banknote aria-hidden />,
              onSelect: () =>
                void navigate({
                  to: '/profesores/$id/pago',
                  params: { id: teacher.id },
                }),
              reason: unpaidReason(teacher),
            }
      }
      onActive={(isActive) => mutateAsync({ id: teacher.id, isActive })}
      onOpen={onOpen}
    />
  );
}

/**
 * Adds a teacher, or edits `teacher`. It is open from its mount, and
 * `onClose` runs after it faded out. The caller renders it outside the rows,
 * because a write can take the row away.
 */
export function TeacherSheet({
  teacher,
  onClose,
}: {
  teacher?: Teacher;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(true);
  const create = useMutation(trpc.teachers.create.mutationOptions());
  const edit = useMutation(trpc.teachers.edit.mutationOptions());
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(teacherForm),
    shouldFocusError: false,
    defaultValues: {
      lastName: teacher?.lastName ?? '',
      name: teacher?.name ?? '',
    },
  });
  const save = handleSubmit((values) => {
    const saved = fullName(values);
    if (teacher)
      edit.mutate(
        { id: teacher.id, ...values },
        {
          onSuccess: () => {
            setOpen(false);
            toast.success(`Guardaste los datos de ${saved}.`, {
              action: {
                label: 'Ver profesor',
                href: `/profesores/${teacher.id}`,
              },
            });
          },
        },
      );
    else
      create.mutate(values, {
        onSuccess: ({ id }) => {
          setOpen(false);
          toast.success(`Agregaste a ${saved}.`, {
            action: { label: 'Ver profesor', href: `/profesores/${id}` },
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
      title={teacher ? 'Editar profesor' : 'Agregar profesor'}
      isDirty={formState.isDirty}
      isPending={isPending}
      error={errorText(create.error ?? edit.error)}
      submit={isPending ? 'Guardando…' : 'Guardar profesor'}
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

/** The step before a delete. The caller renders it outside the rows. */
export function DeleteTeacher({
  teacher,
  onClose,
  onDeleted,
}: {
  teacher: Teacher;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const remove = useMutation(trpc.teachers.delete.mutationOptions());
  return (
    <DeletePerson
      person={teacher}
      kind="profesor"
      isPending={remove.isPending}
      error={remove.error}
      onDelete={(onSuccess) => remove.mutate({ id: teacher.id }, { onSuccess })}
      onClose={onClose}
      onDeleted={onDeleted}
    />
  );
}

/** The dialog that is open for a teacher. */
export type OpenTeacherDialog = { type: TeacherDialog; teacher: Teacher };

/** The open dialog of a teacher menu. The caller renders it outside the rows, because a write can take the row away. */
export function TeacherDialogs({
  open,
  onClose,
}: {
  open: OpenTeacherDialog;
  onClose: () => void;
}) {
  const { type, teacher } = open;
  if (type === 'edit')
    return (
      <TeacherSheet
        key={`edit-${teacher.id}`}
        teacher={teacher}
        onClose={onClose}
      />
    );
  return (
    <DeleteTeacher
      key={`delete-${teacher.id}`}
      teacher={teacher}
      onClose={onClose}
    />
  );
}
