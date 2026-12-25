import { useMutation, useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { inferRouterOutputs } from '@trpc/server';
import { format } from 'date-fns';
import { Undo2 } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import { AddClass } from '../../components/add-class.tsx';
import { IconButton } from '../../components/button.tsx';
import { ConfirmForm } from '../../components/confirm-form.tsx';
import { ValidationError } from '../../components/form/validation-error.tsx';
import { Modal } from '../../components/modal.tsx';
import { MonthPicker } from '../../components/month-picker.tsx';
import { PageHeader } from '../../components/page-header.tsx';
import { Spinner } from '../../components/spinner.tsx';
import { AddTeacherPayment } from '../../components/teacher-payments.tsx';
import { fullName, methodLabels } from '../../format.ts';
import type { AppRouter } from '../../server/router/index.ts';
import { errorText, trpc } from '../../trpc.ts';

type HistoryEntry =
  inferRouterOutputs<AppRouter>['teachers']['history'][number];

type Payment = Extract<HistoryEntry, { type: 'payment' }>;

const paymentText = ({ value, date }: Payment) =>
  `el pago de $ ${value} del ${format(date, 'dd/MM/yyyy')}`;

function UndoPayment({
  payment,
  onClose,
}: {
  payment: Payment;
  onClose: () => void;
}) {
  const undo = useMutation(trpc.teacherPayments.undo.mutationOptions());
  return (
    <ConfirmForm
      body={`Se borra ${paymentText(payment)}. Sus clases se vuelven a deber y se pueden cambiar.`}
      onConfirm={() => undo.mutate({ id: payment.id }, { onSuccess: onClose })}
      onCancel={onClose}
      error={errorText(undo.error)}
      isConfirming={undo.isPending}
    />
  );
}

function HistoryRow({
  entry,
  onUndo,
}: {
  entry: HistoryEntry;
  onUndo: (payment: Payment) => void;
}) {
  const isPayment = entry.type === 'payment';
  return (
    <li
      className={`flex items-center justify-between gap-3 rounded-lg px-6 py-2 ${isPayment ? 'flex-wrap bg-teal-100/50' : 'bg-primary-100/50'}`}
    >
      <div>
        <h3 className="font-bold">{isPayment ? 'Pago' : 'Clase'}</h3>
        <p>
          {format(entry.date, isPayment ? 'dd/MM/yyyy' : 'dd/MM/yyyy HH:mm')}
        </p>
      </div>
      <p className="text-center">
        {isPayment
          ? methodLabels[entry.paymentMethod]
          : entry.students
              .map((student) => `${student.lastName} ${student.name}`)
              .join(', ') || 'Sin alumnos'}
      </p>
      <div className="ml-auto flex shrink-0 items-center gap-3">
        <p className="text-xl">
          {isPayment ? `$ ${entry.value}` : `${entry.hours} h`}
        </p>
        {isPayment && (
          <IconButton
            label={`Deshacer ${paymentText(entry)}`}
            onClick={() => onUndo(entry)}
          >
            <Undo2 size={20} />
          </IconButton>
        )}
      </div>
    </li>
  );
}

function History({ teacherId }: { teacherId: string }) {
  const [month, setMonth] = useState(() => format(new Date(), 'yyyy-MM'));
  const [undoing, setUndoing] = useState<Payment>();
  const close = () => setUndoing(undefined);
  const { data, error, isPending } = useQuery(
    trpc.teachers.history.queryOptions({ teacherId, month }),
  );
  return (
    <section
      aria-label="Historial"
      className="flex flex-col items-center gap-3"
    >
      <MonthPicker value={month} onChange={setMonth} />
      {isPending && <Spinner />}
      <ValidationError message={errorText(error)} />
      {data?.length === 0 && (
        <p className="italic">No hay registros para este mes</p>
      )}
      <ul className="flex w-full flex-col gap-3">
        {data?.map((entry) => (
          <HistoryRow key={entry.id} entry={entry} onUndo={setUndoing} />
        ))}
      </ul>
      {undoing && (
        <Modal title="¿Deshacer pago?" onClose={close}>
          <UndoPayment payment={undoing} onClose={close} />
        </Modal>
      )}
    </section>
  );
}

/**
 * With `gcTime` 0 the edit form of the list, which reads the same query, never
 * opens with old values.
 */
function Teacher({ id }: { id: string }) {
  const { data: teacher, error } = useQuery(
    trpc.teachers.single.queryOptions({ id }, { gcTime: 0 }),
  );
  if (!teacher)
    return (
      <>
        <PageHeader title="Profesor" />
        {error ? <ValidationError message={errorText(error)} /> : <Spinner />}
      </>
    );
  return (
    <>
      <PageHeader title={fullName(teacher)} />
      <div className="flex flex-col items-center gap-1">
        <ValidationError message={errorText(error)} />
        {!teacher.isActive && <p>El profesor está desactivado</p>}
        <p className={Number(teacher.amountOwed) > 0 ? 'text-red-500' : ''}>
          Se le debe: $ {teacher.amountOwed}
        </p>
      </div>
      <AddTeacherPayment teacherId={id} />
      <AddClass
        teacher={teacher}
        reason={
          teacher.isActive
            ? undefined
            : 'Para agregar una clase, primero activá al profesor.'
        }
      />
      <History teacherId={id} />
    </>
  );
}

function TeacherPage() {
  const { id } = Route.useParams();
  return (
    <section className="flex w-full max-w-2xl flex-col gap-3 p-4">
      {/** The server answers an id that is not a UUID with JSON, not with a text. */}
      {z.uuid().safeParse(id).success ? (
        <Teacher key={id} id={id} />
      ) : (
        <>
          <PageHeader title="Profesor" />
          <ValidationError message="El profesor no existe." />
        </>
      )}
    </section>
  );
}

export const Route = createFileRoute('/profesores/$id')({
  component: TeacherPage,
});
