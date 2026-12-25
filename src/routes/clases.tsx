import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import { format } from 'date-fns';
import { Lock, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import { AddClass } from '../components/add-class.tsx';
import { IconButton, PillButton } from '../components/button.tsx';
import { ClassDetail } from '../components/class-detail.tsx';
import { ConfirmForm } from '../components/confirm-form.tsx';
import { ValidationError } from '../components/form/validation-error.tsx';
import { Modal } from '../components/modal.tsx';
import { PageHeader } from '../components/page-header.tsx';
import { Spinner } from '../components/spinner.tsx';
import { errorText, trpc } from '../trpc.ts';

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

function Classes() {
  const [deleting, setDeleting] = useState<string>();
  const { clase } = Route.useSearch();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const list = useInfiniteQuery(
    trpc.classSessions.all.infiniteQueryOptions(
      {},
      { getNextPageParam: (page) => page.nextCursor },
    ),
  );
  const classes = list.data?.pages.flatMap((page) => page.classSessions);
  const close = () => setDeleting(undefined);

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
                    <Link
                      to="/clases"
                      search={{ clase: id }}
                      replace
                      resetScroll={false}
                      className="flex flex-wrap items-center gap-x-2 underline-offset-4 hover:underline max-lg:min-h-11"
                    >
                      <span>{start}</span>
                      <span>
                        {teacherLastName} {teacherName}
                      </span>
                    </Link>
                    {locked && (
                      <p className="flex items-center gap-1 text-sm italic">
                        <Lock size={16} /> Pagada al profesor
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <IconButton
                      label={`Eliminar la clase del ${start}`}
                      disabled={locked}
                      onClick={() => setDeleting(id)}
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
      {deleting && (
        <Modal title="¿Eliminar clase?" onClose={close}>
          <DeleteClass id={deleting} onClose={close} />
        </Modal>
      )}
      {clase && (
        <ClassDetail
          key={clase}
          id={clase}
          onClose={() => {
            /** A press elsewhere during the fade must not lead back here. */
            const { pathname, search } = router.latestLocation;
            if (pathname === '/clases' && search.clase === clase)
              void navigate({
                search: (old) => ({ ...old, clase: undefined }),
                replace: true,
                resetScroll: false,
              });
          }}
        />
      )}
    </section>
  );
}

export const Route = createFileRoute('/clases')({
  validateSearch: z.object({ clase: z.uuid().optional().catch(undefined) }),
  component: Classes,
});
