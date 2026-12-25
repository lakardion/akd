import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { format } from 'date-fns';
import { Lock, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { AddClass } from '../components/add-class.tsx';
import { IconButton, PillButton } from '../components/button.tsx';
import { ClassSheet } from '../components/class-sheet.tsx';
import { ConfirmForm } from '../components/confirm-form.tsx';
import { ValidationError } from '../components/form/validation-error.tsx';
import { Modal } from '../components/modal.tsx';
import { PageHeader } from '../components/page-header.tsx';
import { Spinner } from '../components/spinner.tsx';
import { toast } from '../components/ui/toast.tsx';
import type { ClassFormSource } from '../components/use-class-form.ts';
import { errorText, queryClient, trpc } from '../trpc.ts';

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

type Dialog = ClassFormSource | { type: 'delete'; id: string };

function Classes() {
  const [dialog, setDialog] = useState<Dialog>();
  const list = useInfiniteQuery(
    trpc.classSessions.all.infiniteQueryOptions(
      {},
      { getNextPageParam: (page) => page.nextCursor },
    ),
  );
  const classes = list.data?.pages.flatMap((page) => page.classSessions);
  /** A dialog that fades out never clears the next one. */
  const close = () => setDialog((now) => (now === dialog ? undefined : now));
  /**
   * The class is read before the sheet opens, so the sheet does not read this
   * query, which its own save changes. A slow answer does not replace a dialog
   * that this page opened meanwhile.
   */
  const openEdit = async (id: string) => {
    try {
      const from = await queryClient.query(
        trpc.classSessions.detail.queryOptions({ id }, { gcTime: 0 }),
      );
      setDialog((now) => now ?? { type: 'edit', from });
    } catch (error) {
      toast.error(errorText(error) ?? '', { duration: Infinity });
    }
  };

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
                      onClick={() => void openEdit(id)}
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
      {dialog?.type === 'delete' && (
        <Modal title="¿Eliminar clase?" onClose={close}>
          <DeleteClass id={dialog.id} onClose={close} />
        </Modal>
      )}
      {dialog && dialog.type !== 'delete' && (
        <ClassSheet source={dialog} onClose={close} />
      )}
    </section>
  );
}

export const Route = createFileRoute('/clases')({ component: Classes });
