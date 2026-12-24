import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { inferRouterOutputs } from '@trpc/server';
import { format } from 'date-fns';
import { useState } from 'react';
import { z } from 'zod';
import { AddClass } from '../../components/add-class.tsx';
import { ValidationError } from '../../components/form/validation-error.tsx';
import { MonthPicker } from '../../components/month-picker.tsx';
import { Spinner } from '../../components/spinner.tsx';
import type { AppRouter } from '../../server/router/index.ts';
import { studentStatus } from '../../student-status.ts';
import { errorText, trpc } from '../../trpc.ts';

type HistoryEntry =
  inferRouterOutputs<AppRouter>['students']['history'][number];

const methodLabels = { CASH: 'Efectivo', TRANSFER: 'Transferencia' };

function HistoryRow({ entry }: { entry: HistoryEntry }) {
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
      <div className="text-right">
        <p className="text-xl">{entry.hours} h</p>
        {isPayment && <p>$ {entry.value}</p>}
      </div>
    </li>
  );
}

function History({ studentId }: { studentId: string }) {
  const [month, setMonth] = useState(() => format(new Date(), 'yyyy-MM'));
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
          <HistoryRow key={entry.id} entry={entry} />
        ))}
      </ul>
    </section>
  );
}

/**
 * With `gcTime` 0 the edit form of the list, which reads the same query, never
 * opens with old values.
 */
function Student({ id }: { id: string }) {
  const { data: student, error } = useQuery(
    trpc.students.single.queryOptions({ id }, { gcTime: 0 }),
  );
  if (!student && error) return <ValidationError message={errorText(error)} />;
  if (!student) return <Spinner />;
  const status = studentStatus(student);
  return (
    <>
      <header className="flex flex-col items-center gap-1">
        <h1 className="text-center text-3xl">
          {student.lastName} {student.name}
        </h1>
        <ValidationError message={errorText(error)} />
        <p className="flex items-center gap-2">
          <span className={`size-3 rounded-full ${status.color}`} />
          {status.label}
        </p>
        <p>Saldo: {student.balance} h</p>
        {Number(student.debtHours) > 0 && (
          <p className="text-red-500">
            Deuda: {student.debtHours} h ($ {student.debtAmount})
          </p>
        )}
      </header>
      <AddClass student={student} disabled={!student.isActive} />
      <History studentId={id} />
    </>
  );
}

function StudentPage() {
  const { id } = Route.useParams();
  return (
    <section className="flex w-full max-w-2xl flex-col gap-3 overflow-auto p-4">
      {/** The server answers an id that is not a UUID with JSON, not with a text. */}
      {z.uuid().safeParse(id).success ? (
        <Student key={id} id={id} />
      ) : (
        <ValidationError message="El alumno no existe." />
      )}
    </section>
  );
}

export const Route = createFileRoute('/alumnos/$id')({
  component: StudentPage,
});
