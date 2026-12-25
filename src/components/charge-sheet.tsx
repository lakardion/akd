import { skipToken, useMutation, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { inferRouterOutputs } from '@trpc/server';
import { useId, useState, type ReactNode } from 'react';
import { hours, typed } from '../amounts.ts';
import {
  fullName,
  hoursText,
  instant,
  isoDay,
  moneyText,
  type Method,
} from '../format.ts';
import type { AppRouter } from '../server/router/index.ts';
import { errorText, trpc } from '../trpc.ts';
import { ButtonLink } from './button-link.tsx';
import { DayField, MethodField, TextField } from './fields.tsx';
import { FormSheet } from './form-sheet.tsx';
import {
  Bone,
  EmptyState,
  ErrorState,
  ErrorText,
  Skeleton,
} from './states.tsx';
import { RadioGroup, RadioGroupItem } from './ui/radio-group.tsx';
import { toast } from './ui/toast.tsx';
import { DateText, Hours, Money, PersonName } from './values.tsx';

type Student = {
  id: string;
  name: string;
  lastName: string;
  balance: string;
  debtHours: string;
};

/** A small debt can cost `0.00`, so read its hours. */
export const owes = (student: { debtHours: string }) =>
  Number(student.debtHours) > 0;

/**
 * What every cobro shares. It is open from its mount, and `onClose` runs after
 * it faded out, so the caller renders it only while it is wanted.
 */
function ChargeForm({
  student,
  title,
  note,
  total,
  totalNote,
  totalError,
  isIncomplete = false,
  isDirty = false,
  mutation,
  onSave,
  onClose,
  children,
}: {
  student: Student;
  title: string;
  /** Muted text under the name. */
  note?: ReactNode;
  /** Without it the save is off, unless `isIncomplete`. */
  total?: string | number;
  /** Muted text under the amount. Pass a no-break space to keep its line. */
  totalNote?: ReactNode;
  /** Takes the place of the total. */
  totalError?: ReactNode;
  /** Fields are missing. The save stays on, so that a press shows the errors. */
  isIncomplete?: boolean;
  /** A change in the children. */
  isDirty?: boolean;
  mutation: { isPending: boolean; error: unknown };
  onSave: (
    payment: { studentId: string; date: Date; paymentMethod: Method },
    options: { onSuccess: () => void },
  ) => void;
  onClose: () => void;
  children: (isSent: boolean) => ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const [initialDay] = useState(isoDay);
  const [day, setDay] = useState(initialDay);
  const [method, setMethod] = useState<Method>('CASH');
  const [isSent, setIsSent] = useState(false);
  return (
    <FormSheet
      open={open}
      onClose={() => setOpen(false)}
      onClosed={onClose}
      title={title}
      /** An empty day is a change too: somebody is typing. */
      isDirty={isDirty || day !== initialDay || method !== 'CASH'}
      isPending={mutation.isPending}
      canSave={isIncomplete || total !== undefined}
      error={errorText(mutation.error)}
      total={
        totalError ? (
          <div className="basis-full">{totalError}</div>
        ) : (
          <div role="status" className="basis-full">
            <p className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">Total</span>
              <span className="text-2xl font-bold">
                <Money value={total} />
              </span>
            </p>
            {totalNote && (
              <p className="text-right text-sm text-muted-foreground">
                {totalNote}
              </p>
            )}
          </div>
        )
      }
      submit={mutation.isPending ? 'Registrando…' : 'Registrar cobro'}
      onSubmit={() => {
        setIsSent(true);
        if (!day || total === undefined) return;
        onSave(
          {
            studentId: student.id,
            date: instant(day),
            paymentMethod: method,
          },
          {
            onSuccess: () => {
              setOpen(false);
              toast.success(
                `Cobraste ${moneyText(total)} a ${fullName(student)}.`,
              );
            },
          },
        );
      }}
    >
      <div>
        <Link
          to="/alumnos/$id"
          params={{ id: student.id }}
          className="flex min-h-11 items-center text-lg underline-offset-4 hover:underline lg:min-h-0"
        >
          <PersonName person={student} />
        </Link>
        {note && <p className="text-sm text-muted-foreground">{note}</p>}
      </div>
      <div className="grid gap-5 sm:grid-cols-2 sm:gap-3">
        <DayField
          label="Fecha"
          value={day}
          onChange={setDay}
          error={isSent && !day ? 'Elegí una fecha.' : undefined}
        />
        <MethodField value={method} onChange={setMethod} />
      </div>
      {children(isSent)}
    </FormSheet>
  );
}

/** The classes that a student owes, one row each, with what each costs. */
export function OwedClasses({
  rows,
}: {
  rows: inferRouterOutputs<AppRouter>['students']['debts'];
}) {
  return (
    <ul>
      {rows.map((row) => (
        <li key={row.id} className="flex justify-between gap-4 border-b py-2">
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <DateText date={row.date} />
            {!row.isGiven && (
              <span className="text-muted-foreground"> · futura</span>
            )}
            <span className="block text-sm text-muted-foreground">
              {fullName({
                name: row.teacherName,
                lastName: row.teacherLastName,
              })}
            </span>
          </span>
          <span className="text-right whitespace-nowrap">
            <Money value={row.amount} />
            <span className="block text-sm text-muted-foreground">
              <Hours short value={row.hours} /> ×{' '}
              <Money short value={row.rate} />
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Charges all the classes that a student owes. */
function DebtSheet({
  student,
  onClose,
}: {
  student: Student;
  onClose: () => void;
}) {
  const pay = useMutation(trpc.payments.payDebtTotal.mutationOptions());
  /** After the save the list stays as it was until the sheet is gone. */
  const debts = useQuery(
    trpc.students.debts.queryOptions(
      { studentId: student.id },
      { gcTime: 0, enabled: pay.isIdle || pay.isError },
    ),
  );
  /** The server stores the sum of these rounded amounts. */
  const total =
    debts.isSuccess && !debts.isFetching && debts.data.length > 0
      ? debts.data.reduce((sum, row) => sum + Number(row.amount), 0)
      : undefined;
  return (
    <ChargeForm
      student={student}
      title="Cobrar deuda"
      total={total}
      mutation={pay}
      onSave={pay.mutate}
      onClose={onClose}
    >
      {() => (
        <section aria-label="Clases que debe" className="flex flex-col">
          <h3 className="border-b-2 border-axis pb-1.5 text-sm font-semibold">
            Se cobran todas las clases que debe
          </h3>
          {debts.isError && (
            <ErrorState
              onRetry={() => void debts.refetch()}
              isRetrying={debts.isFetching}
            >
              {errorText(debts.error)}
            </ErrorState>
          )}
          {debts.isPending && !debts.isError && (
            <Skeleton className="mt-3 flex flex-col gap-3">
              <Bone className="w-2/3" />
              <Bone className="w-1/2" />
            </Skeleton>
          )}
          {debts.data?.length === 0 && (
            <EmptyState>Ya no debe ninguna clase.</EmptyState>
          )}
          {debts.data && <OwedClasses rows={debts.data} />}
        </section>
      )}
    </ChargeForm>
  );
}

/** A ref that runs on mount only, because its identity never changes. */
export const showNearest = (element: HTMLElement | null) =>
  element?.scrollIntoView({ block: 'nearest' });

/** One row of the list of purchases. */
function Row({
  value,
  isInvalid,
  description,
  hours: packHours,
  price,
  isHourly,
}: {
  value: string;
  isInvalid: boolean;
  description: string;
  hours?: string;
  price: string;
  isHourly?: boolean;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 border-b px-2 py-2.5 hover:bg-accent has-data-checked:bg-muted">
      <RadioGroupItem value={value} aria-invalid={isInvalid} />
      <span className="min-w-0 grow [overflow-wrap:anywhere]">
        {description}
        {packHours && (
          <span className="block text-sm text-muted-foreground">
            <Hours short value={packHours} />
          </span>
        )}
      </span>
      <span className="whitespace-nowrap">
        <Money value={price} />
        {isHourly && ' / h'}
      </span>
    </label>
  );
}

/** Sells a package or hours at a price per hour. */
function HoursSheet({
  student,
  onClose,
}: {
  student: Student;
  onClose: () => void;
}) {
  /** `pack:<id>` or `rate:<id>`. */
  const [choice, setChoice] = useState('');
  const [amount, setAmount] = useState('');
  const choiceErrorId = useId();
  const create = useMutation(trpc.payments.create.mutationOptions());
  const packages = useQuery(
    trpc.rates.hourPackages.queryOptions(undefined, { gcTime: 0 }),
  );
  const rates = useQuery(
    trpc.rates.hourRates.queryOptions({ type: 'STUDENT' }, { gcTime: 0 }),
  );
  const [kind, id] = choice.split(':');
  const typedHours = typed(hours).safeParse(amount);
  const purchase =
    kind === 'pack'
      ? { hourPackageId: id! }
      : kind === 'rate' && typedHours.success
        ? { hourRateId: id!, hours: typedHours.data }
        : undefined;
  /** After the save the quote stays as it was until the sheet is gone. */
  const quote = useQuery(
    trpc.payments.quote.queryOptions(purchase ?? skipToken, {
      gcTime: 0,
      enabled: create.isIdle || create.isError,
    }),
  );
  const sale =
    purchase && quote.isSuccess && !quote.isFetching ? quote.data : undefined;
  const hasRows = Boolean(packages.data?.length || rates.data?.length);
  const isLoaded = packages.isSuccess && rates.isSuccess;
  const failed = [packages, rates].filter((list) => list.isError);
  return (
    <ChargeForm
      student={student}
      title="Registrar cobro"
      note={`Tiene ${hoursText(student.balance)} a favor`}
      total={sale?.value}
      totalNote={
        sale
          ? `Queda con ${hoursText(Number(student.balance) + Number(sale.hours))} a favor`
          : '\u00a0'
      }
      totalError={
        quote.isError && (
          <ErrorState
            onRetry={() => void quote.refetch()}
            isRetrying={quote.isFetching}
          >
            {errorText(quote.error)}
          </ErrorState>
        )
      }
      isIncomplete={hasRows && !purchase}
      isDirty={choice !== ''}
      mutation={create}
      onSave={(payment, options) =>
        purchase && create.mutate({ ...payment, purchase }, options)
      }
      onClose={onClose}
    >
      {(isSent) => (
        <>
          {failed.map((list, index) => (
            <ErrorState
              key={index}
              onRetry={() => void list.refetch()}
              isRetrying={list.isFetching}
            >
              {errorText(list.error)}
            </ErrorState>
          ))}
          {failed.length === 0 && !isLoaded && (
            <Skeleton className="flex flex-col gap-3">
              <Bone className="w-2/3" />
              <Bone className="w-1/2" />
            </Skeleton>
          )}
          {isLoaded && !hasRows && (
            <EmptyState
              action={
                <ButtonLink to="/precios" variant="outline">
                  Ver precios
                </ButtonLink>
              }
            >
              Todavía no hay paquetes ni precios.
            </EmptyState>
          )}
          {hasRows && (
            <div className="flex flex-col gap-1.5">
              {isSent && !choice && (
                <ErrorText id={choiceErrorId}>
                  Elegí un paquete o un precio por hora.
                </ErrorText>
              )}
              <RadioGroup
                aria-label="Qué compra"
                aria-describedby={isSent && !choice ? choiceErrorId : undefined}
                value={choice}
                onValueChange={(next) => setChoice(next ?? '')}
                className="flex flex-col gap-0"
              >
                {packages.data?.length ? (
                  <section className="flex flex-col">
                    <h3 className="border-b-2 border-axis pb-1.5 text-sm font-semibold">
                      Paquetes
                    </h3>
                    {packages.data.map((pack) => (
                      <Row
                        key={pack.id}
                        value={`pack:${pack.id}`}
                        isInvalid={isSent && !choice}
                        description={pack.description}
                        hours={pack.packHours}
                        price={pack.totalValue}
                      />
                    ))}
                  </section>
                ) : null}
                {rates.data?.length ? (
                  <section className="mt-4 flex flex-col">
                    <h3 className="border-b-2 border-axis pb-1.5 text-sm font-semibold">
                      Horas sueltas
                    </h3>
                    {rates.data.map((rate) => (
                      <Row
                        key={rate.id}
                        value={`rate:${rate.id}`}
                        isInvalid={isSent && !choice}
                        description={rate.description}
                        price={rate.rate}
                        isHourly
                      />
                    ))}
                  </section>
                ) : null}
              </RadioGroup>
            </div>
          )}
          {kind === 'rate' && (
            <div ref={showNearest}>
              <TextField
                label="Cantidad de horas"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                error={
                  isSent && !typedHours.success
                    ? !amount.trim()
                      ? 'Escribí la cantidad de horas.'
                      : typedHours.error.issues[0]?.message
                    : undefined
                }
              />
            </div>
          )}
        </>
      )}
    </ChargeForm>
  );
}

/**
 * The sheet of a cobro: a debt is charged whole, and without one hours are
 * sold. The save changes the debt and the balance, and must not swap the sheet
 * or its texts, so it keeps the student of its first render.
 */
export function ChargeSheet({
  student,
  onClose,
}: {
  student: Student;
  onClose: () => void;
}) {
  const [first] = useState(student);
  return owes(first) ? (
    <DebtSheet student={first} onClose={onClose} />
  ) : (
    <HoursSheet student={first} onClose={onClose} />
  );
}
