import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { inferRouterOutputs } from '@trpc/server';
import { useState } from 'react';
import { z } from 'zod';
import { monthSearch } from '../../month.ts';
import { AddClass } from '../../components/add-class.tsx';
import {
  ChargeSheet,
  OwedClasses,
  owes,
} from '../../components/charge-sheet.tsx';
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
import { Bone, ErrorState, Skeleton } from '../../components/states.tsx';
import {
  DeleteStudent,
  StudentMenu,
  StudentSheet,
  type Student as StudentRow,
  type StudentDialog,
} from '../../components/student-actions.tsx';
import { DebtMark, Hours, Money } from '../../components/values.tsx';
import { Button } from '../../components/ui/button.tsx';
import { UndoButton, UndoPayment } from '../../components/undo-payment.tsx';
import {
  day,
  fullName,
  methodLabels,
  moneyText,
  thisMonth,
  times,
} from '../../format.ts';
import type { AppRouter } from '../../server/router/index.ts';
import { errorText, isRefusal, queryClient, trpc } from '../../trpc.ts';

type Payment = Extract<
  inferRouterOutputs<AppRouter>['students']['history'][number],
  { type: 'payment' }
>;

function StudentHistory({
  student,
  onOpenClass,
}: {
  student: StudentRow;
  onOpenClass: (id: string) => void;
}) {
  const { mes: month = thisMonth() } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [undoing, setUndoing] = useState<Payment>();
  const { data, error, isFetching, refetch } = useQuery(
    trpc.students.history.queryOptions({ studentId: student.id, month }),
  );
  const sum = (type: 'class' | 'payment') =>
    data?.reduce((all, e) => all + (e.type === type ? Number(e.hours) : 0), 0);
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
        left={{ label: 'Usó', total: <Hours value={sum('class')} /> }}
        right={{ label: 'Compró', total: <Hours value={sum('payment')} /> }}
        rows={data?.map((entry): HistoryRow => {
          if (entry.type === 'payment')
            return {
              id: entry.id,
              date: entry.date,
              isComing: false,
              title: (
                <strong>
                  {entry.isDebtPayment ? 'Cobro de deuda' : 'Cobro'}
                </strong>
              ),
              detail: methodLabels[entry.paymentMethod],
              right: (
                <>
                  <b>
                    <Hours value={entry.hours} />
                  </b>
                  <span className="block text-sm text-muted-foreground">
                    <Money value={entry.value} />
                  </span>
                </>
              ),
              action: (
                <UndoButton
                  label={`Deshacer el cobro de ${moneyText(entry.value)} del ${day(entry.date)}`}
                  onClick={() => setUndoing(entry)}
                />
              ),
            };
          const owed = Number(entry.debtHours) > 0;
          return {
            id: entry.id,
            date: entry.date,
            isComing: !entry.isGiven,
            title: `Clase con ${fullName({ name: entry.teacherName, lastName: entry.teacherLastName })}`,
            onOpen: () => onOpenClass(entry.id),
            detail: times(entry.date, entry.hours),
            left: (
              <>
                <Hours value={entry.hours} />
                {owed && (
                  <span className="block text-sm">
                    <DebtMark>
                      {Number(entry.debtHours) < Number(entry.hours) && (
                        <Hours short value={entry.debtHours} />
                      )}
                    </DebtMark>
                  </span>
                )}
              </>
            ),
          };
        })}
      />
      {undoing && (
        <UndoPayment
          key={undoing.id}
          payment={undoing}
          student={student}
          /** A dialog that fades out can end after a newer one opened, so it clears only its own. */
          onClose={() =>
            setUndoing((now) => (now === undoing ? undefined : now))
          }
        />
      )}
    </>
  );
}

/** What the student owes, or else the hours in favor. A student can have both: the debt is the larger line. */
function Account({ student }: { student: StudentRow }) {
  const isOwing = owes(student);
  return (
    <dl className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
      <dt className="font-bold">{isOwing ? 'Debe' : 'Horas a favor'}</dt>
      <dd className="ml-auto text-3xl font-extrabold">
        {isOwing ? (
          <DebtMark hideWord>
            <Money value={student.debtAmount} />
          </DebtMark>
        ) : (
          <Hours value={student.balance} />
        )}
      </dd>
      {isOwing && (
        <dd className="basis-full text-right font-semibold">
          <Hours value={student.debtHours} />
        </dd>
      )}
      {Number(student.comingDebtAmount) > 0 && (
        <dd className="basis-full text-right text-sm text-muted-foreground">
          Incluye <Money short value={student.comingDebtAmount} /> de clases
          futuras
        </dd>
      )}
      {isOwing && Number(student.balance) > 0 && (
        <dd className="basis-full text-right text-sm text-muted-foreground">
          Tiene <Hours short value={student.balance} /> a favor
        </dd>
      )}
    </dl>
  );
}

/** The owed classes, loaded when the list opens. */
function OwedList({ studentId, isOff }: { studentId: string; isOff: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const debts = useQuery(
    trpc.students.debts.queryOptions(
      { studentId },
      /** The save of the sheet would refresh the list that the sheet still shows. */
      { gcTime: 0, enabled: isOpen && !isOff },
    ),
  );
  return (
    <details
      className="-mx-4 border-t px-4 open:pb-3 lg:-mx-6 lg:px-6"
      onToggle={(event) => setIsOpen(event.currentTarget.open)}
    >
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold underline-offset-4 hover:underline lg:min-h-10 lg:py-2.5">
        Ver clases adeudadas
      </summary>
      {debts.isError && (
        <ErrorState
          onRetry={() => void debts.refetch()}
          isRetrying={debts.isFetching}
        >
          {errorText(debts.error)}
        </ErrorState>
      )}
      {debts.isPending && !debts.isError && (
        <Skeleton className="flex flex-col gap-3 pb-3">
          <Bone className="w-2/3" />
          <Bone className="w-1/2" />
        </Skeleton>
      )}
      {debts.data && <OwedClasses rows={debts.data} />}
    </details>
  );
}

/**
 * With `gcTime` 0 the page never starts from the balance of an older visit,
 * which a cobro keeps from its first render.
 */
function Student({ id }: { id: string }) {
  const [open, setOpen] = useState<StudentDialog>();
  const [classId, setClassId] = useState<string>();
  const navigate = Route.useNavigate();
  const close = (type: StudentDialog) => () =>
    setOpen((now) => (now === type ? undefined : now));
  const {
    data: student,
    error,
    isRefetching,
    refetch,
  } = useQuery(
    trpc.students.single.queryOptions(
      { id },
      /** The refresh after a delete would ask for a student who is gone. */
      { gcTime: 0, enabled: open !== 'delete' },
    ),
  );
  if (!student && isRefusal(error)) return <PersonMissing to="/alumnos" />;
  if (!student)
    return (
      <PersonPagePending
        to="/alumnos"
        error={error ? errorText(error) : undefined}
        onRetry={() => void refetch()}
      />
    );
  const studies = [student.course, student.faculty, student.university]
    .filter(Boolean)
    .join(' · ');
  return (
    <>
      <PersonPage
        to="/alumnos"
        title={fullName(student)}
        person={student}
        menu={<StudentMenu isPage student={student} onOpen={setOpen} />}
        about={
          (!student.isActive || studies) && (
            <>
              {!student.isActive && <strong>Inactivo</strong>}
              {!student.isActive && studies && ' · '}
              {studies}
            </>
          )
        }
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
            <Account student={student} />
          </>
        }
        actions={
          <>
            <Button onClick={() => setOpen('charge')}>
              {owes(student) ? 'Cobrar deuda' : 'Registrar cobro'}
            </Button>
            <AddClass
              student={student}
              variant="outline"
              reason={
                student.isActive
                  ? undefined
                  : 'Para agregar una clase, primero activá al alumno.'
              }
            />
          </>
        }
        details={
          <>
            {owes(student) && (
              <OwedList studentId={student.id} isOff={open === 'charge'} />
            )}
            <NextClasses
              person={{ studentId: student.id }}
              onOpen={setClassId}
            />
          </>
        }
        history={<StudentHistory student={student} onOpenClass={setClassId} />}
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
      {open === 'charge' && (
        <ChargeSheet student={student} onClose={close('charge')} />
      )}
      {open === 'edit' && (
        <StudentSheet student={student} onClose={close('edit')} />
      )}
      {open === 'delete' && (
        <DeleteStudent
          student={student}
          onClose={close('delete')}
          onDeleted={() => {
            /** The list is not active here, so it would open with the deleted student from its cache. */
            queryClient.removeQueries(trpc.students.list.queryFilter());
            void navigate({ to: '/alumnos', replace: true });
          }}
        />
      )}
    </>
  );
}

function StudentPage() {
  const { id } = Route.useParams();
  /** The server answers an id that is not a UUID with JSON, not with a text. */
  return z.uuid().safeParse(id).success ? (
    <Student key={id} id={id} />
  ) : (
    <PersonMissing to="/alumnos" />
  );
}

export const Route = createFileRoute('/alumnos/$id')({
  validateSearch: monthSearch,
  component: StudentPage,
});
