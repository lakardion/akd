import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { inferRouterOutputs } from '@trpc/server';
import { useId, useState } from 'react';
import { z } from 'zod';
import { monthSearch } from '../../month.ts';
import { AddClass } from '../../components/add-class.tsx';
import { ButtonLink } from '../../components/button-link.tsx';
import {
  MonthHistory,
  type HistoryRow,
} from '../../components/month-history.tsx';
import {
  PersonMissing,
  PersonPagePending,
} from '../../components/person-page-states.tsx';
import { ClassDetail } from '../../components/class-detail.tsx';
import { NextClasses, PersonPage } from '../../components/person-page.tsx';
import { ErrorState } from '../../components/states.tsx';
import {
  DeleteTeacher,
  TeacherMenu,
  TeacherSheet,
  unpaidReason,
  type Teacher,
  type TeacherDialog,
} from '../../components/teacher-actions.tsx';
import { Button } from '../../components/ui/button.tsx';
import {
  UndoButton,
  UndoTeacherPayment,
} from '../../components/undo-payment.tsx';
import { Money } from '../../components/values.tsx';
import {
  classesText,
  day,
  fullName,
  hoursText,
  methodLabels,
  moneyText,
  thisMonth,
  times,
} from '../../format.ts';
import type { AppRouter } from '../../server/router/index.ts';
import { errorText, isRefusal, queryClient, trpc } from '../../trpc.ts';

type Payment = Extract<
  inferRouterOutputs<AppRouter>['teachers']['history'][number],
  { type: 'payment' }
>;

function TeacherHistory({
  teacher,
  onOpenClass,
}: {
  teacher: Teacher;
  onOpenClass: (id: string) => void;
}) {
  const { mes: month = thisMonth() } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [undoing, setUndoing] = useState<Payment>();
  const { data, error, isFetching, refetch } = useQuery(
    trpc.teachers.history.queryOptions({ teacherId: teacher.id, month }),
  );
  const sum = (type: 'class' | 'payment') =>
    data?.reduce(
      (all, e) =>
        all +
        (e.type === type ? Number(e.type === 'class' ? e.total : e.value) : 0),
      0,
    );
  return (
    <>
      <MonthHistory
        month={month}
        onMonth={(next) =>
          void navigate({
            search: { mes: next === thisMonth() ? undefined : next },
            resetScroll: false,
          })
        }
        error={error ? errorText(error) : undefined}
        isFetching={isFetching}
        onRetry={() => void refetch()}
        left={{ label: 'Ganó', total: <Money value={sum('class')} /> }}
        right={{ label: 'Se le pagó', total: <Money value={sum('payment')} /> }}
        rows={data?.map((entry): HistoryRow => {
          if (entry.type === 'payment')
            return {
              id: entry.id,
              date: entry.date,
              isComing: false,
              title: <strong>Pago</strong>,
              detail: `${methodLabels[entry.paymentMethod]} · ${classesText(entry.classCount)}`,
              right: (
                <b>
                  <Money value={entry.value} />
                </b>
              ),
              action: (
                <UndoButton
                  label={`Deshacer el pago de ${moneyText(entry.value)} del ${day(entry.date)}`}
                  onClick={() => setUndoing(entry)}
                />
              ),
            };
          return {
            id: entry.id,
            date: entry.date,
            isComing: !entry.isGiven,
            title: entry.students.length
              ? entry.students.map(fullName).join(', ')
              : 'Clase sin alumnos',
            onOpen: () => onOpenClass(entry.id),
            detail: `${times(entry.date, entry.hours)} · ${hoursText(entry.hours)}`,
            left: (
              <>
                <Money value={entry.total} />
                {!!entry.students.length && (
                  <span className="block text-sm text-muted-foreground">
                    {entry.isPaid ? 'Pagada' : <strong>Sin pagar</strong>}
                  </span>
                )}
              </>
            ),
          };
        })}
      />
      {undoing && (
        <UndoTeacherPayment
          key={undoing.id}
          payment={undoing}
          teacher={teacher}
          /** A dialog that fades out can end after a newer one opened, so it clears only its own. */
          onClose={() =>
            setUndoing((now) => (now === undoing ? undefined : now))
          }
        />
      )}
    </>
  );
}

/** A link to the payment page. It is a button that is off, with its reason, when no class is unpaid. */
function PayTeacher({ teacher }: { teacher: Teacher }) {
  const reasonId = useId();
  const reason = unpaidReason(teacher);
  if (!reason)
    return (
      <ButtonLink to="/profesores/$id/pago" params={{ id: teacher.id }}>
        Registrar pago
      </ButtonLink>
    );
  return (
    <>
      <Button disabled aria-describedby={reasonId}>
        Registrar pago
      </Button>
      <p
        data-reason
        id={reasonId}
        role="status"
        className="text-sm text-muted-foreground"
      >
        {reason}
      </p>
    </>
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
  const [classId, setClassId] = useState<string>();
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
            <PayTeacher teacher={teacher} />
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
        details={
          <NextClasses person={{ teacherId: teacher.id }} onOpen={setClassId} />
        }
        history={<TeacherHistory teacher={teacher} onOpenClass={setClassId} />}
      />
      {classId && (
        <ClassDetail
          key={classId}
          id={classId}
          /** A sheet that fades out can end after a newer one opened, so it clears only its own. */
          onClose={() =>
            setClassId((now) => (now === classId ? undefined : now))
          }
        />
      )}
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
  validateSearch: monthSearch,
  component: TeacherPage,
});
