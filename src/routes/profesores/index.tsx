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
import { errorText, trpc } from '../../trpc.ts';

type Teacher =
  inferRouterOutputs<AppRouter>['teachers']['allSearch']['teachers'][number];

const required = z.string().trim().min(1, 'Requerido');
const teacherForm = z.object({
  lastName: required,
  name: required,
});

const fields = [
  ['lastName', 'Apellido'],
  ['name', 'Nombre'],
] as const;

function TeacherForm({
  id,
  defaultValues,
  onClose,
}: {
  id?: string;
  defaultValues?: z.infer<typeof teacherForm>;
  onClose: () => void;
}) {
  const create = useMutation(trpc.teachers.create.mutationOptions());
  const edit = useMutation(trpc.teachers.edit.mutationOptions());
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(teacherForm),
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
function EditTeacher({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error } = useQuery(
    trpc.teachers.single.queryOptions({ id }, { gcTime: 0 }),
  );
  if (!data && error) return <ValidationError message={errorText(error)} />;
  if (!data) return <Spinner />;
  return <TeacherForm id={id} onClose={onClose} defaultValues={data} />;
}

function DeleteTeacher({ id, onClose }: { id: string; onClose: () => void }) {
  const remove = useMutation(trpc.teachers.delete.mutationOptions());
  return (
    <ConfirmForm
      body="Si el profesor tiene pagos o clases, no se borra: queda desactivado."
      onConfirm={() => remove.mutate({ id }, { onSuccess: onClose })}
      onCancel={onClose}
      error={errorText(remove.error)}
      isConfirming={remove.isPending}
    />
  );
}

function TeacherRow({
  teacher,
  onOpen,
}: {
  teacher: Teacher;
  onOpen: (type: 'edit' | 'delete') => void;
}) {
  const active = useMutation(trpc.teachers.active.mutationOptions());
  const { id, isActive } = teacher;
  const name = `${teacher.lastName} ${teacher.name}`;
  return (
    <PersonRow
      id={id}
      name={name}
      isActive={isActive}
      active={active}
      onOpen={onOpen}
    >
      <Link to="/profesores/$id" params={{ id }} className="hover:underline">
        {name}
      </Link>
    </PersonRow>
  );
}

const titles = {
  create: 'Agregar profesor',
  edit: 'Editar profesor',
  delete: '¿Eliminar profesor?',
};

function Teachers() {
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<
    { type: 'create' } | { type: 'edit' | 'delete'; id: string }
  >();
  const list = useInfiniteQuery(
    trpc.teachers.allSearch.infiniteQueryOptions(
      { query },
      {
        getNextPageParam: (page) => page.nextCursor,
        placeholderData: keepPreviousData,
      },
    ),
  );
  const teachers = list.data?.pages.flatMap((page) => page.teachers);
  const close = () => setDialog(undefined);

  return (
    <section className="flex w-full max-w-2xl flex-col gap-3 p-4">
      <PageHeader title="Profesores" />
      <PillButton onClick={() => setDialog({ type: 'create' })}>
        Agregar profesor
      </PillButton>
      <SearchInput label="Buscar profesores" onSearch={setQuery} />
      <div className="flex grow flex-col items-center gap-3 overflow-auto">
        {list.isPending && <Spinner />}
        {teachers?.length === 0 && <p>No hay profesores para mostrar</p>}
        <ul className="flex w-full flex-col gap-3">
          {teachers?.map((teacher) => (
            <TeacherRow
              key={teacher.id}
              teacher={teacher}
              onOpen={(type) => setDialog({ type, id: teacher.id })}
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
          {dialog.type === 'create' && <TeacherForm onClose={close} />}
          {dialog.type === 'edit' && (
            <EditTeacher id={dialog.id} onClose={close} />
          )}
          {dialog.type === 'delete' && (
            <DeleteTeacher id={dialog.id} onClose={close} />
          )}
        </Modal>
      )}
    </section>
  );
}

export const Route = createFileRoute('/profesores/')({ component: Teachers });
