import { skipToken, useMutation, useQuery } from '@tanstack/react-query';
import {
  createColumnHelper,
  rowSelectionFeature,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import type { inferRouterOutputs } from '@trpc/server';
import { format } from 'date-fns';
import { useEffect, useId, useState } from 'react';
import type { AppRouter } from '../server/router/index.ts';
import { errorText, trpc } from '../trpc.ts';
import { Modal } from './modal.tsx';
import { PaymentForm } from './payment-form.tsx';
import { Spinner } from './spinner.tsx';
import { unpaidReason, type Teacher } from './teacher-actions.tsx';
import { Button } from './ui/button.tsx';

type UnpaidClass =
  inferRouterOutputs<AppRouter>['classSessions']['unpaid'][number];

const dateText = (date: Date) => format(date, 'dd/MM/yyyy HH:mm');

const features = tableFeatures({ rowSelectionFeature });
const column = createColumnHelper<typeof features, UnpaidClass>();
const columns = column.columns([
  column.display({
    id: 'selected',
    header: ({ table }) => {
      const isAll = table.getIsAllRowsSelected();
      const isSome = table.getSelectedRowModel().rows.length > 0;
      return (
        <input
          type="checkbox"
          aria-label="Elegir todas las clases"
          className="size-5 align-middle"
          ref={(input) => {
            if (input) input.indeterminate = isSome && !isAll;
          }}
          checked={isAll}
          onChange={table.getToggleAllRowsSelectedHandler()}
        />
      );
    },
    cell: ({ row }) => (
      <input
        type="checkbox"
        aria-label={`Elegir la clase del ${dateText(row.original.date)}`}
        className="size-5 align-middle"
        checked={row.getIsSelected()}
        onChange={row.getToggleSelectedHandler()}
      />
    ),
  }),
  column.accessor('date', {
    header: 'Fecha',
    cell: ({ getValue }) => dateText(getValue()),
  }),
  column.accessor('studentCount', { header: 'Alumnos' }),
  column.accessor('hours', { header: 'Horas' }),
  column.accessor('teacherRate', { header: 'Precio' }),
  column.accessor('total', { header: 'Total' }),
]);

/** The table needs the same list on each render. */
const noClasses: UnpaidClass[] = [];

function TeacherPayment({
  teacherId,
  onClose,
}: {
  teacherId: string;
  onClose: () => void;
}) {
  const [triedEmpty, setTriedEmpty] = useState(false);
  const unpaid = useQuery(
    trpc.classSessions.unpaid.queryOptions({ teacherId }, { gcTime: 0 }),
  );
  const create = useMutation(trpc.teacherPayments.create.mutationOptions());
  const table = useTable({
    features,
    columns,
    data: unpaid.data ?? noClasses,
    getRowId: (row) => row.id,
  });
  /** Only the classes of the last list: one that another user paid is out. */
  const classSessionIds = table.getSelectedRowModel().rows.map((row) => row.id);
  const isEmpty = classSessionIds.length === 0;
  /** Off during the save, which makes the chosen classes paid. */
  const quote = useQuery(
    trpc.teacherPayments.quote.queryOptions(
      isEmpty ? skipToken : { teacherId, classSessionIds },
      { gcTime: 0, enabled: !create.isPending },
    ),
  );

  /** A refusal does not name the class, so the new list leaves it out. */
  const { refetch } = unpaid;
  useEffect(() => {
    if (create.error || quote.error) void refetch();
  }, [create.error, quote.error, refetch]);

  return (
    <PaymentForm
      total={
        quote.isSuccess && !quote.isFetching ? quote.data.value : undefined
      }
      error={
        errorText(quote.error ?? create.error ?? unpaid.error) ??
        (triedEmpty && isEmpty && unpaid.data?.length
          ? 'Elegí al menos una clase.'
          : undefined)
      }
      isPending={create.isPending || quote.isFetching || unpaid.isFetching}
      onSave={(payment) => {
        /** The refusal of the last save is old now. */
        create.reset();
        setTriedEmpty(isEmpty && Boolean(unpaid.data));
        if (isEmpty) {
          if (!unpaid.data) void refetch();
          return;
        }
        /** After a failed quote no total is on the screen: ask again, save nothing. */
        if (!quote.isSuccess) {
          void quote.refetch();
          return;
        }
        create.mutate(
          { ...payment, teacherId, classSessionIds },
          { onSuccess: onClose },
        );
      }}
      onClose={onClose}
    >
      {unpaid.isPending && <Spinner />}
      {unpaid.data?.length === 0 && (
        <p className="text-center italic">No hay clases sin pagar</p>
      )}
      {Boolean(unpaid.data?.length) && (
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <caption className="text-left text-base">Clases sin pagar</caption>
            <thead className="bg-primary-200">
              {table.getHeaderGroups().map((group) => (
                <tr key={group.id}>
                  {group.headers.map((header) => (
                    <th key={header.id} scope="col" className="p-1">
                      <table.FlexRender header={header} />
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  className="odd:bg-primary-50 even:bg-primary-100"
                >
                  {row.getAllCells().map((cell) => (
                    <td key={cell.id} className="p-1">
                      <table.FlexRender cell={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PaymentForm>
  );
}

/** The button to pay a teacher for chosen classes, with its dialog. It is off, with its reason, when no class is unpaid. */
export function AddTeacherPayment({ teacher }: { teacher: Teacher }) {
  const [isOpen, setIsOpen] = useState(false);
  const reasonId = useId();
  const close = () => setIsOpen(false);
  const reason = unpaidReason(teacher);
  return (
    <>
      <Button
        disabled={Boolean(reason)}
        aria-describedby={reason ? reasonId : undefined}
        onClick={() => setIsOpen(true)}
      >
        Registrar pago
      </Button>
      {reason && (
        <p
          data-reason
          id={reasonId}
          role="status"
          className="text-sm text-muted-foreground"
        >
          {reason}
        </p>
      )}
      {isOpen && (
        <Modal title="Registrar pago" onClose={close}>
          <TeacherPayment teacherId={teacher.id} onClose={close} />
        </Modal>
      )}
    </>
  );
}
