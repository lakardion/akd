import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { inferRouterOutputs } from '@trpc/server';
import { format } from 'date-fns';
import { useState } from 'react';
import { z } from 'zod';
import { AddClass } from '../../components/add-class.tsx';
import { ValidationError } from '../../components/form/validation-error.tsx';
import { MonthPicker } from '../../components/month-picker.tsx';
import { methodLabels } from '../../components/payment-form.tsx';
import { Spinner } from '../../components/spinner.tsx';
import type { AppRouter } from '../../server/router/index.ts';
import { errorText, trpc } from '../../trpc.ts';

type HistoryEntry =
  inferRouterOutputs<AppRouter>['teachers']['history'][number];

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
          : entry.students
              .map((student) => `${student.lastName} ${student.name}`)
              .join(', ') || 'Sin alumnos'}
      </p>
      <p className="shrink-0 text-xl">
        {isPayment ? `$ ${entry.value}` : `${entry.hours} h`}
      </p>
    </li>
  );
}

function History({ teacherId }: { teacherId: string }) {
  const [month, setMonth] = useState(() => format(new Date(), 'yyyy-MM'));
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
function Teacher({ id }: { id: string }) {
  const { data: teacher, error } = useQuery(
    trpc.teachers.single.queryOptions({ id }, { gcTime: 0 }),
  );
  if (!teacher && error) return <ValidationError message={errorText(error)} />;
  if (!teacher) return <Spinner />;
  return (
    <>
      <header className="flex flex-col items-center gap-1">
        <h1 className="text-center text-3xl">
          {teacher.lastName} {teacher.name}
        </h1>
        <ValidationError message={errorText(error)} />
        {!teacher.isActive && <p>El profesor está desactivado</p>}
        <p className={Number(teacher.amountOwed) > 0 ? 'text-red-500' : ''}>
          Se le debe: $ {teacher.amountOwed}
        </p>
      </header>
      <AddClass teacher={teacher} disabled={!teacher.isActive} />
      <History teacherId={id} />
    </>
  );
}

function TeacherPage() {
  const { id } = Route.useParams();
  return (
    <section className="flex w-full max-w-2xl flex-col gap-3 overflow-auto p-4">
      {/** The server answers an id that is not a UUID with JSON, not with a text. */}
      {z.uuid().safeParse(id).success ? (
        <Teacher key={id} id={id} />
      ) : (
        <ValidationError message="El profesor no existe." />
      )}
    </section>
  );
}

export const Route = createFileRoute('/profesores/$id')({
  component: TeacherPage,
});
