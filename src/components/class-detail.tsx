import { useMutation, useQuery } from '@tanstack/react-query';
import { CalendarPlus, Pencil, Trash2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { product } from '../amounts.ts';
import {
  classState,
  day,
  fullName,
  hoursText,
  moneyText,
  studentsText,
  times,
} from '../format.ts';
import { errorText, isRefusal, trpc } from '../trpc.ts';
import { ClassSheet } from './class-sheet.tsx';
import { ConfirmDialog } from './confirm-dialog.tsx';
import { Bone, ErrorState, ErrorText, Skeleton } from './states.tsx';
import { Button } from './ui/button.tsx';
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from './ui/sheet.tsx';
import { toast } from './ui/toast.tsx';
import { copyDate, type ClassFormSource } from './use-class-form.ts';
import { ClassRule, DebtMark, Money, PersonName } from './values.tsx';

const DetailRow = ({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) => (
  <div className="grid grid-cols-[7rem_1fr] gap-3 border-b py-2.5">
    <dt className="text-muted-foreground">{name}</dt>
    <dd className="min-w-0 break-words">{children}</dd>
  </div>
);

/** The words that name a class: its teacher, its day and its times. */
export const classSubject = (row: {
  date: Date;
  hours: string;
  teacherName: string;
  teacherLastName: string;
}) =>
  `${fullName({ name: row.teacherName, lastName: row.teacherLastName })}, ${day(row.date)}, ${times(row.date, row.hours)}`;

/**
 * The step before the delete of a class. It is open from its mount, and
 * `onClose` runs after it faded out. `onDeleted` runs after the delete, as
 * the dialog closes.
 */
export function DeleteClass({
  row,
  onClose,
  onDeleted,
}: {
  row: {
    id: string;
    date: Date;
    hours: string;
    teacherName: string;
    teacherLastName: string;
    students: {
      id: string;
      name: string;
      lastName: string;
      debtHours: string;
      debtAmount: string;
    }[];
  };
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const [open, setOpen] = useState(true);
  const remove = useMutation(trpc.classSessions.delete.mutationOptions());
  const subject = classSubject(row);
  const debts = row.students.filter((s) => Number(s.debtHours) > 0);
  return (
    <ConfirmDialog
      open={open}
      onClose={() => setOpen(false)}
      onClosed={onClose}
      title={
        <>
          ¿Eliminar la clase de <s>{subject}</s>?
        </>
      }
      confirm={
        remove.isPending ? (
          'Eliminando…'
        ) : (
          <>
            <Trash2 aria-hidden />
            Eliminar clase
          </>
        )
      }
      isPending={remove.isPending}
      error={errorText(remove.error)}
      onConfirm={() =>
        remove.mutate(
          { id: row.id },
          {
            onSuccess: () => {
              toast.success(`Eliminaste la clase de ${subject}.`);
              setOpen(false);
              onDeleted?.();
            },
          },
        )
      }
    >
      {row.students.length ? (
        <>
          <span className="block">
            Los alumnos recuperan las horas de esta clase, y se borran sus
            deudas por ella.
          </span>
          {debts.length > 0 && (
            <span className="block">
              Deudas que se borran:{' '}
              {debts
                .map((s) => `${fullName(s)}, ${moneyText(s.debtAmount)}`)
                .join('; ')}
            </span>
          )}
        </>
      ) : (
        <span className="block">
          La clase no tiene alumnos, así que no cambia ninguna cuenta.
        </span>
      )}
    </ConfirmDialog>
  );
}

/**
 * One class, with its edit, its copy and its delete. The sheet is open from its mount, and
 * `onClose` runs after it faded out.
 */
export function ClassDetail({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(true);
  /** The open form holds the class as it was at the press, so its save does not change what it shows. `'delete'` is the delete step. */
  const [action, setAction] = useState<ClassFormSource | 'delete'>();
  const reasonId = useId();
  const errorId = useId();
  const { data, error, isFetching, refetch } = useQuery(
    trpc.classSessions.detail.queryOptions(
      { id },
      {
        gcTime: 0,
        /** The refresh after a delete would ask for a class that is gone. */
        enabled: open && action !== 'delete',
      },
    ),
  );
  const count = data?.students.length ?? 0;
  const debts = data?.students.filter((s) => Number(s.debtHours) > 0) ?? [];
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && setOpen(false)}
      onOpenChangeComplete={(next) => !next && onClose()}
    >
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Clase</SheetTitle>
        </SheetHeader>
        <div
          tabIndex={0}
          role="region"
          aria-label="Detalle de la clase"
          className="min-h-0 grow overflow-y-auto p-5 -outline-offset-2 lg:px-7"
        >
          {error && (
            <div id={errorId}>
              {isRefusal(error) ? (
                <ErrorText>{errorText(error)}</ErrorText>
              ) : (
                <ErrorState
                  onRetry={() => void refetch()}
                  isRetrying={isFetching}
                >
                  {errorText(error)}
                </ErrorState>
              )}
            </div>
          )}
          {!data && !error && (
            <Skeleton className="flex flex-col gap-4">
              <Bone className="h-8 w-48" />
              <Bone className="h-4 w-full" />
              <Bone className="h-4 w-2/3" />
              <Bone className="mt-6 h-40 w-full" />
            </Skeleton>
          )}
          {data && (
            <>
              <p className="font-semibold">{day(data.date)}</p>
              <p className="mt-1 text-[28px] leading-9 font-extrabold">
                {times(data.date, data.hours)}
              </p>
              <p className="mt-3 flex items-center gap-3 text-sm font-semibold">
                <ClassRule
                  date={data.date}
                  length={data.hours}
                  className="w-24 shrink-0"
                />
                {classState(data.date, data.hours)}, {hoursText(data.hours)}
              </p>
              <dl className="mt-6 border-t-2 border-axis">
                <DetailRow name="Profesor">
                  <PersonName
                    person={{
                      name: data.teacherName,
                      lastName: data.teacherLastName,
                    }}
                  />
                </DetailRow>
                <DetailRow name="Le corresponde">
                  <b className="font-bold">
                    <Money
                      value={product(data.hours, data.teacherRate, count)}
                    />
                  </b>
                  <span className="block text-sm text-muted-foreground">
                    {hoursText(data.hours)} × {studentsText(count)} ×{' '}
                    {moneyText(data.teacherRate)} ({data.teacherRateDescription}
                    )
                  </span>
                </DetailRow>
                {(data.paidOn || count > 0) && (
                  <DetailRow name="Pago">
                    {data.paidOn
                      ? `Pagada el ${day(data.paidOn)}`
                      : 'Sin pagar'}
                  </DetailRow>
                )}
              </dl>
              <h3 className="mt-8 border-b-2 border-axis pb-1.5 font-bold">
                {studentsText(count)}
              </h3>
              {count === 0 && (
                <p className="py-3 text-muted-foreground">
                  La clase no tiene alumnos.
                </p>
              )}
              <ul>
                {data.students.map((student) => (
                  <li
                    key={student.id}
                    className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 border-b py-2"
                  >
                    <span className="min-w-40 flex-1">
                      <PersonName person={student} />
                    </span>
                    {Number(student.debtHours) > 0 ? (
                      <span className="ml-auto flex items-center gap-3 text-sm">
                        {hoursText(student.debtHours)}
                        <DebtMark>
                          <Money short value={student.debtAmount} />
                        </DebtMark>
                      </span>
                    ) : (
                      <span className="ml-auto text-sm text-muted-foreground">
                        Sin deuda por esta clase
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {debts.length > 0 && (
                <p className="flex justify-between pt-2.5 font-bold">
                  Total{' '}
                  <DebtMark>
                    <Money
                      value={debts.reduce(
                        (sum, s) => sum + Number(s.debtAmount),
                        0,
                      )}
                    />
                  </DebtMark>
                </p>
              )}
            </>
          )}
        </div>
        {data && (
          <SheetFooter className="flex-wrap">
            {data.locked && (
              <p id={reasonId} className="basis-full text-sm font-medium">
                No se puede editar ni eliminar: está pagada al profesor. Primero
                deshacé el pago.
              </p>
            )}
            <Button
              variant="outline"
              disabled={data.locked || !!error}
              aria-describedby={
                data.locked ? reasonId : error ? errorId : undefined
              }
              onClick={() => setAction({ type: 'edit', from: data })}
            >
              <Pencil aria-hidden /> Editar
            </Button>
            <Button
              variant="outline"
              disabled={!!error}
              aria-describedby={error ? errorId : undefined}
              onClick={() => setAction({ type: 'copy', from: data })}
            >
              <CalendarPlus aria-hidden /> Duplicar
            </Button>
            <Button
              variant="destructive"
              className="ml-auto"
              disabled={data.locked}
              aria-describedby={data.locked ? reasonId : undefined}
              onClick={() => setAction('delete')}
            >
              <Trash2 aria-hidden /> Eliminar
            </Button>
            <p className="basis-full text-sm text-muted-foreground">
              Duplicar abre una copia para el {day(copyDate(data.date))}.
            </p>
          </SheetFooter>
        )}
        {action && action !== 'delete' && (
          <ClassSheet
            key={action.type}
            source={action}
            onClose={() =>
              setAction((current) => (current === action ? undefined : current))
            }
          />
        )}
        {action === 'delete' && data && (
          <DeleteClass
            row={data}
            onDeleted={() => setOpen(false)}
            onClose={() =>
              setAction((current) =>
                current === 'delete' ? undefined : current,
              )
            }
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
