import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, Pencil } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { product } from '../amounts.ts';
import { day, hoursText, moneyText, studentsText, times } from '../format.ts';
import { errorText, isRefusal, trpc } from '../trpc.ts';
import { ClassSheet } from './class-sheet.tsx';
import { Bone, ErrorState, ErrorText, Skeleton } from './states.tsx';
import { Button } from './ui/button.tsx';
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from './ui/sheet.tsx';
import { copyDate, type ClassFormSource } from './use-class-form.ts';
import { DebtMark, Money, PersonName } from './values.tsx';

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

/**
 * One class, with its edit and its copy. The sheet is open from its mount, and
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
  /** The class as it was at the press, so the save of the form does not change what the form shows. */
  const [form, setForm] = useState<ClassFormSource>();
  const reasonId = useId();
  const errorId = useId();
  const { data, error, isFetching, refetch } = useQuery(
    trpc.classSessions.detail.queryOptions(
      { id },
      { gcTime: 0, enabled: open },
    ),
  );
  const count = data?.students.length ?? 0;
  const debts = data?.students.filter((s) => Number(s.debtHours) > 0) ?? [];
  const now = new Date();
  const state =
    data &&
    (new Date(
      data.date.getTime() + Math.round(Number(data.hours) * 60) * 60_000,
    ) <= now
      ? 'Dada'
      : data.date > now
        ? 'Por dar'
        : 'En curso');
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
              <p className="mt-3 text-sm font-semibold">
                {state}, {hoursText(data.hours)}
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
                No se puede editar: está pagada al profesor. Primero deshacé el
                pago.
              </p>
            )}
            <Button
              variant="outline"
              disabled={data.locked || !!error}
              aria-describedby={
                data.locked ? reasonId : error ? errorId : undefined
              }
              onClick={() => setForm({ type: 'edit', from: data })}
            >
              <Pencil aria-hidden /> Editar
            </Button>
            <Button
              variant="outline"
              disabled={!!error}
              aria-describedby={error ? errorId : undefined}
              onClick={() => setForm({ type: 'copy', from: data })}
            >
              <CalendarPlus aria-hidden /> Duplicar
            </Button>
            <p className="basis-full text-sm text-muted-foreground">
              Duplicar abre una copia para el {day(copyDate(data.date))}.
            </p>
          </SheetFooter>
        )}
        {form && (
          <ClassSheet
            key={form.type}
            source={form}
            onClose={() =>
              setForm((current) => (current === form ? undefined : current))
            }
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
