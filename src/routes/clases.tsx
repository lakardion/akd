import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { format } from 'date-fns';
import { Lock, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { AddClass } from '../components/add-class.tsx';
import { IconButton, PillButton } from '../components/button.tsx';
import { ClassForm } from '../components/class-form.tsx';
import { ConfirmForm } from '../components/confirm-form.tsx';
import { ValidationError } from '../components/form/validation-error.tsx';
import { Modal } from '../components/modal.tsx';
import { PageHeader } from '../components/page-header.tsx';
import { Spinner } from '../components/spinner.tsx';
import { errorText, trpc } from '../trpc.ts';

/** With `gcTime` 0 the form never opens with the values before the last edit. */
function EditClass({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error } = useQuery(
    trpc.classSessions.detail.queryOptions({ id }, { gcTime: 0 }),
  );
  if (!data && error) return <ValidationError message={errorText(error)} />;
  if (!data) return <Spinner />;
  return <ClassForm source={{ type: 'edit', from: data }} onClose={onClose} />;
}

function DeleteClass({ id, onClose }: { id: string; onClose: () => void }) {
  const remove = useMutation(trpc.classSessions.delete.mutationOptions());
  return (
    <ConfirmForm
      body="Los alumnos recuperan las horas de esta clase, y se borran sus deudas por ella."
      onConfirm={() => remove.mutate({ id }, { onSuccess: onClose })}
      onCancel={onClose}
      error={errorText(remove.error)}
      isConfirming={remove.isPending}
    />
  );
}

const titles = {
  edit: 'Editar clase',
  delete: '¿Eliminar clase?',
};

function Classes() {
  const [dialog, setDialog] = useState<{
    type: 'edit' | 'delete';
    id: string;
  }>();
  const list = useInfiniteQuery(
    trpc.classSessions.all.infiniteQueryOptions(
      {},
      { getNextPageParam: (page) => page.nextCursor },
    ),
  );
  const classes = list.data?.pages.flatMap((page) => page.classSessions);
  const close = () => setDialog(undefined);

  return (
    <section className="flex w-full max-w-2xl flex-col gap-3 p-4">
      <PageHeader title="Clases" />
      <AddClass />
      <div className="flex grow flex-col items-center gap-3 overflow-auto">
        {list.isPending && <Spinner />}
        {classes?.length === 0 && <p>No hay clases para mostrar</p>}
        <ul className="flex w-full flex-col gap-3">
          {classes?.map(
            ({ id, date, locked, teacherName, teacherLastName }) => {
              const start = format(date, 'dd/MM/yyyy HH:mm');
              return (
                <li
                  key={id}
                  className="flex items-center justify-between gap-2 rounded-md bg-gray-300 px-2 py-3 sm:px-20"
                >
                  <div
                    className={`flex flex-wrap items-center gap-x-2 ${date < new Date() ? 'opacity-60' : ''}`}
                  >
                    <p>{start}</p>
                    <p>
                      {teacherLastName} {teacherName}
                    </p>
                    {locked && (
                      <p className="flex items-center gap-1 text-sm italic">
                        <Lock size={16} /> Pagada al profesor
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <IconButton
                      label={`Editar la clase del ${start}`}
                      disabled={locked}
                      onClick={() => setDialog({ type: 'edit', id })}
                    >
                      <Pencil size={20} />
                    </IconButton>
                    <IconButton
                      label={`Eliminar la clase del ${start}`}
                      disabled={locked}
                      onClick={() => setDialog({ type: 'delete', id })}
                    >
                      <Trash2 size={20} />
                    </IconButton>
                  </div>
                </li>
              );
            },
          )}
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
          {dialog.type === 'edit' && (
            <EditClass id={dialog.id} onClose={close} />
          )}
          {dialog.type === 'delete' && (
            <DeleteClass id={dialog.id} onClose={close} />
          )}
        </Modal>
      )}
    </section>
  );
}

export const Route = createFileRoute('/clases')({ component: Classes });
