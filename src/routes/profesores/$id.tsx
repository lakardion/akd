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
import {
  PersonMissing,
  PersonPagePending,
} from '../../components/person-page-states.tsx';
import { NextClasses, PersonPage } from '../../components/person-page.tsx';
import { Spinner } from '../../components/spinner.tsx';
import { ErrorState } from '../../components/states.tsx';
import {
  DeleteTeacher,
  TeacherMenu,
  TeacherSheet,
  type Teacher,
  type TeacherDialog,
} from '../../components/teacher-actions.tsx';
import { AddTeacherPayment } from '../../components/teacher-payments.tsx';
import { Money } from '../../components/values.tsx';
import { fullName, methodLabels } from '../../format.ts';
import type { AppRouter } from '../../server/router/index.ts';
import { errorText, isRefusal, queryClient, trpc } from '../../trpc.ts';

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
    <div className="flex flex-col items-center gap-3 p-4 lg:p-6">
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
    </div>
  );
}

/** What is owed for the classes that are given, and below it what the coming classes will add. */
function Account({ teacher }: { teacher: Teacher }) {
  return (
    <dl className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <dt className="font-bold">
          Por pagar{' '}
          <span className="block text-sm font-normal text-muted-foreground">
            Clases dadas
          </span>
        </dt>
        <dd className="ml-auto text-3xl font-extrabold">
          <Money value={teacher.givenAmount} />
        </dd>
      </div>
      <div className="flex flex-wrap justify-between gap-x-2 border-t pt-3 text-sm text-muted-foreground">
        <dt>De clases futuras</dt>
        <dd className="ml-auto">
          <Money value={teacher.comingAmount} />
        </dd>
      </div>
    </dl>
  );
}

/** With `gcTime` 0 the page never starts from the values of an older visit. */
function TeacherPageContent({ id }: { id: string }) {
  const [open, setOpen] = useState<TeacherDialog>();
  const navigate = Route.useNavigate();
  const close = (type: TeacherDialog) => () =>
    setOpen((now) => (now === type ? undefined : now));
  const {
    data: teacher,
    error,
    isRefetching,
    refetch,
  } = useQuery(
    trpc.teachers.single.queryOptions(
      { id },
      /** The refresh after a delete would ask for a teacher who is gone. */
      { gcTime: 0, enabled: open !== 'delete' },
    ),
  );
  if (!teacher && isRefusal(error)) return <PersonMissing to="/profesores" />;
  if (!teacher)
    return (
      <PersonPagePending
        to="/profesores"
        error={error ? errorText(error) : undefined}
        onRetry={() => void refetch()}
      />
    );
  return (
    <>
      <PersonPage
        to="/profesores"
        title={fullName(teacher)}
        person={teacher}
        menu={<TeacherMenu isPage teacher={teacher} onOpen={setOpen} />}
        about={!teacher.isActive && <strong>Inactivo</strong>}
        account={
          <>
            {error && (
              <ErrorState
                isRetrying={isRefetching}
                onRetry={() => void refetch()}
              >
                {errorText(error)}
              </ErrorState>
            )}
            <Account teacher={teacher} />
          </>
        }
        actions={
          <>
            <AddTeacherPayment teacher={teacher} />
            <AddClass
              teacher={teacher}
              variant="outline"
              reason={
                teacher.isActive
                  ? undefined
                  : 'Para agregar una clase, primero activá al profesor.'
              }
            />
          </>
        }
        details={<NextClasses person={{ teacherId: teacher.id }} />}
        history={<History teacherId={teacher.id} />}
      />
      {open === 'edit' && (
        <TeacherSheet teacher={teacher} onClose={close('edit')} />
      )}
      {open === 'delete' && (
        <DeleteTeacher
          teacher={teacher}
          onClose={close('delete')}
          onDeleted={() => {
            /** The list is not active here, so it would open with the deleted teacher from its cache. */
            queryClient.removeQueries(trpc.teachers.list.queryFilter());
            void navigate({ to: '/profesores', replace: true });
          }}
        />
      )}
    </>
  );
}

function TeacherPage() {
  const { id } = Route.useParams();
  /** The server answers an id that is not a UUID with JSON, not with a text. */
  return z.uuid().safeParse(id).success ? (
    <TeacherPageContent key={id} id={id} />
  ) : (
    <PersonMissing to="/profesores" />
  );
}

export const Route = createFileRoute('/profesores/$id')({
  component: TeacherPage,
});
