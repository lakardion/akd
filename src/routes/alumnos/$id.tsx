import { useMutation, useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { inferRouterOutputs } from '@trpc/server';
import { format } from 'date-fns';
import { Undo2 } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import { AddClass } from '../../components/add-class.tsx';
import { IconButton } from '../../components/button.tsx';
import { DebtSheet, owes } from '../../components/charge-sheet.tsx';
import { ConfirmForm } from '../../components/confirm-form.tsx';
import { ValidationError } from '../../components/form/validation-error.tsx';
import { Modal } from '../../components/modal.tsx';
import { MonthPicker } from '../../components/month-picker.tsx';
import { PageHeader } from '../../components/page-header.tsx';
import { Spinner } from '../../components/spinner.tsx';
import { Button } from '../../components/ui/button.tsx';
import { AddPayment } from '../../components/student-payments.tsx';
import { fullName, methodLabels } from '../../format.ts';
import type { AppRouter } from '../../server/router/index.ts';
import { studentStatus } from '../../student-status.ts';
import { errorText, trpc } from '../../trpc.ts';

type HistoryEntry =
  inferRouterOutputs<AppRouter>['students']['history'][number];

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
  const undo = useMutation(trpc.payments.undo.mutationOptions());
  return (
    <ConfirmForm
      body={`Se borra ${paymentText(payment)}. Las horas compradas salen del saldo, y las de una deuda se vuelven a deber.`}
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
      className={`flex items-center justify-between gap-3 rounded-lg px-6 py-2 ${isPayment ? 'bg-teal-100/50' : 'bg-primary-100/50'}`}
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
          : `${entry.teacherLastName} ${entry.teacherName}`}
      </p>
      <div className="flex items-center gap-3">
        <div className="text-right">
          <p className="text-xl">{entry.hours} h</p>
          {isPayment && <p>$ {entry.value}</p>}
        </div>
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

function History({ studentId }: { studentId: string }) {
  const [month, setMonth] = useState(() => format(new Date(), 'yyyy-MM'));
  const [undoing, setUndoing] = useState<Payment>();
  const close = () => setUndoing(undefined);
  const { data, error, isPending } = useQuery(
    trpc.students.history.queryOptions({ studentId, month }),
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
function Student({ id }: { id: string }) {
  const [isCharging, setIsCharging] = useState(false);
  const { data: student, error } = useQuery(
    trpc.students.single.queryOptions({ id }, { gcTime: 0 }),
  );
  if (!student)
    return (
      <>
        <PageHeader title="Alumno" />
        {error ? <ValidationError message={errorText(error)} /> : <Spinner />}
      </>
    );
  const status = studentStatus(student);
  return (
    <>
      <PageHeader title={fullName(student)} />
      <div className="flex flex-col items-center gap-1">
        <ValidationError message={errorText(error)} />
        <p className="flex items-center gap-2">
          <span className={`size-3 rounded-full ${status.color}`} />
          {status.label}
        </p>
        <p>Saldo: {student.balance} h</p>
        {owes(student) && (
          <p className="text-red-500">
            Deuda: {student.debtHours} h ($ {student.debtAmount})
          </p>
        )}
      </div>
      {owes(student) && (
        <Button onClick={() => setIsCharging(true)}>Cobrar deuda</Button>
      )}
      {/** Outside of the debt check: the save clears the debt while the sheet fades out. */}
      {isCharging && (
        <DebtSheet student={student} onClose={() => setIsCharging(false)} />
      )}
      <AddPayment student={student} />
      <AddClass student={student} disabled={!student.isActive} />
      <History studentId={id} />
    </>
  );
}

function StudentPage() {
  const { id } = Route.useParams();
  return (
    <section className="flex w-full max-w-2xl flex-col gap-3 p-4">
      {/** The server answers an id that is not a UUID with JSON, not with a text. */}
      {z.uuid().safeParse(id).success ? (
        <Student key={id} id={id} />
      ) : (
        <>
          <PageHeader title="Alumno" />
          <ValidationError message="El alumno no existe." />
        </>
      )}
    </section>
  );
}

export const Route = createFileRoute('/alumnos/$id')({
  component: StudentPage,
});
