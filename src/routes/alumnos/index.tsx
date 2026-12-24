import { zodResolver } from '@hookform/resolvers/zod';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
} from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import type { inferRouterOutputs } from '@trpc/server';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { PillButton } from '../../components/button.tsx';
import { ConfirmForm } from '../../components/confirm-form.tsx';
import { Input } from '../../components/form/input.tsx';
import { ValidationError } from '../../components/form/validation-error.tsx';
import { Modal } from '../../components/modal.tsx';
import { PageHeader } from '../../components/page-header.tsx';
import { PersonRow } from '../../components/person-row.tsx';
import { SearchInput } from '../../components/search-input.tsx';
import { Spinner } from '../../components/spinner.tsx';
import type { AppRouter } from '../../server/router/index.ts';
import { studentStatus } from '../../student-status.ts';
import { errorText, trpc } from '../../trpc.ts';

type Student =
  inferRouterOutputs<AppRouter>['students']['allSearch']['students'][number];

const required = z.string().trim().min(1, 'Requerido');
const studentForm = z.object({
  lastName: required,
  name: required,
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

function StudentForm({
  id,
  defaultValues,
  onClose,
}: {
  id?: string;
  defaultValues?: z.infer<typeof studentForm>;
  onClose: () => void;
}) {
  const create = useMutation(trpc.students.create.mutationOptions());
  const edit = useMutation(trpc.students.edit.mutationOptions());
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(studentForm),
    defaultValues,
  });
  const save = handleSubmit((values) =>
    id
      ? edit.mutate({ id, ...values }, { onSuccess: onClose })
      : create.mutate(values, { onSuccess: onClose }),
  );
  return (
    <form onSubmit={save} className="flex flex-col gap-2">
      {fields.map(([name, label]) => (
        <Input
          key={name}
          label={label}
          error={formState.errors[name]?.message}
          {...register(name)}
        />
      ))}
      <ValidationError message={errorText(create.error ?? edit.error)} />
      <div className="flex gap-2">
        <PillButton
          type="submit"
          variant="accent"
          isLoading={create.isPending || edit.isPending}
        >
          {id ? 'Guardar' : 'Agregar'}
        </PillButton>
        <PillButton variant="accent" onClick={onClose}>
          Cancelar
        </PillButton>
      </div>
    </form>
  );
}

/** With `gcTime` 0 the form never opens with the values before the last edit. */
function EditStudent({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error } = useQuery(
    trpc.students.single.queryOptions({ id }, { gcTime: 0 }),
  );
  if (!data && error) return <ValidationError message={errorText(error)} />;
  if (!data) return <Spinner />;
  return (
    <StudentForm
      id={id}
      onClose={onClose}
      defaultValues={{
        ...data,
        university: data.university ?? '',
        faculty: data.faculty ?? '',
        course: data.course ?? '',
      }}
    />
  );
}

function DeleteStudent({ id, onClose }: { id: string; onClose: () => void }) {
  const remove = useMutation(trpc.students.delete.mutationOptions());
  return (
    <ConfirmForm
      body="Si el alumno tiene pagos o clases, no se borra: queda desactivado."
      onConfirm={() => remove.mutate({ id }, { onSuccess: onClose })}
      onCancel={onClose}
      error={errorText(remove.error)}
      isConfirming={remove.isPending}
    />
  );
}

function StudentRow({
  student,
  onOpen,
}: {
  student: Student;
  onOpen: (type: 'edit' | 'delete') => void;
}) {
  const active = useMutation(trpc.students.active.mutationOptions());
  const { id, isActive } = student;
  const name = `${student.lastName} ${student.name}`;
  const status = studentStatus(student);
  return (
    <PersonRow
      id={id}
      name={name}
      isActive={isActive}
      active={active}
      onOpen={onOpen}
    >
      <span
        role="img"
        aria-label={status.label}
        title={status.label}
        className={`size-3 shrink-0 cursor-help rounded-full ${status.color}`}
      />
      <Link to="/alumnos/$id" params={{ id }} className="hover:underline">
        {name}
      </Link>
    </PersonRow>
  );
}

const titles = {
  create: 'Agregar alumno',
  edit: 'Editar alumno',
  delete: '¿Eliminar alumno?',
};

function Students() {
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<
    { type: 'create' } | { type: 'edit' | 'delete'; id: string }
  >();
  const list = useInfiniteQuery(
    trpc.students.allSearch.infiniteQueryOptions(
      { query },
      {
        getNextPageParam: (page) => page.nextCursor,
        placeholderData: keepPreviousData,
      },
    ),
  );
  const students = list.data?.pages.flatMap((page) => page.students);
  const close = () => setDialog(undefined);

  return (
    <section className="flex w-full max-w-2xl flex-col gap-3 p-4">
      <PageHeader title="Alumnos" />
      <PillButton onClick={() => setDialog({ type: 'create' })}>
        Agregar alumno
      </PillButton>
      <SearchInput label="Buscar alumnos" onSearch={setQuery} />
      <div className="flex grow flex-col items-center gap-3 overflow-auto">
        {list.isPending && <Spinner />}
        {students?.length === 0 && <p>No hay alumnos para mostrar</p>}
        <ul className="flex w-full flex-col gap-3">
          {students?.map((student) => (
            <StudentRow
              key={student.id}
              student={student}
              onOpen={(type) => setDialog({ type, id: student.id })}
            />
          ))}
        </ul>
        <ValidationError message={errorText(list.error)} />
        {list.hasNextPage && (
          <PillButton
            variant="accent"
            isLoading={list.isFetchingNextPage}
            disabled={list.isFetching}
            onClick={() => list.fetchNextPage()}
          >
            Cargar más
          </PillButton>
        )}
      </div>
      {dialog && (
        <Modal title={titles[dialog.type]} onClose={close}>
          {dialog.type === 'create' && <StudentForm onClose={close} />}
          {dialog.type === 'edit' && (
            <EditStudent id={dialog.id} onClose={close} />
          )}
          {dialog.type === 'delete' && (
            <DeleteStudent id={dialog.id} onClose={close} />
          )}
        </Modal>
      )}
    </section>
  );
}

export const Route = createFileRoute('/alumnos/')({ component: Students });
