import { skipToken, useMutation, useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { z } from 'zod';
import {
  DiscardDialog,
  useLeaveCheck,
} from '../../components/discard-changes.tsx';
import { DayField, MethodField } from '../../components/fields.tsx';
import { focusFirstError } from '../../components/form-sheet.tsx';
import { PageHeader } from '../../components/page-header.tsx';
import { PersonMissing } from '../../components/person-page-states.tsx';
import {
  Bone,
  EmptyState,
  ErrorState,
  ErrorText,
  Skeleton,
} from '../../components/states.tsx';
import type { Teacher } from '../../components/teacher-actions.tsx';
import { Button } from '../../components/ui/button.tsx';
import { toast } from '../../components/ui/toast.tsx';
import { isDue, UnpaidClasses } from '../../components/unpaid-classes.tsx';
import { Money } from '../../components/values.tsx';
import {
  classesText,
  fullName,
  instant,
  isoDay,
  moneyText,
  thisMonth,
  type Method,
} from '../../format.ts';
import { errorText, isRefusal, queryClient, trpc } from '../../trpc.ts';

/** The choice starts as the classes that are due now. Until the user changes it, `touched` is undefined. */
function Payment({ teacher }: { teacher: Teacher }) {
  const { id } = teacher;
  const navigate = useNavigate();
  const [touched, setTouched] = useState<ReadonlySet<string>>();
  /** The start day stays the same at midnight. */
  const [startDay] = useState(isoDay);
  const [day, setDay] = useState(startDay);
  const [method, setMethod] = useState<Method>('CASH');
  const [isSent, setIsSent] = useState(false);
  const [refused, setRefused] = useState<string>();
  const classErrorId = useId();
  const create = useMutation(trpc.teacherPayments.create.mutationOptions());
  /** False during the save and after it, so that the paid classes stay on the page until it is gone. */
  const isEditing = create.isIdle || create.isError;
  const unpaid = useQuery(
    trpc.classSessions.unpaid.queryOptions(
      { teacherId: id },
      { gcTime: 0, enabled: isEditing },
    ),
  );
  /** A class that left the list is never in the choice. */
  const chosen = (unpaid.data ?? []).filter((row) =>
    touched ? touched.has(row.id) : isDue(row),
  );
  const ids = new Set(chosen.map((row) => row.id));
  const quote = useQuery(
    trpc.teacherPayments.quote.queryOptions(
      chosen.length ? { teacherId: id, classSessionIds: [...ids] } : skipToken,
      {
        gcTime: 0,
        /** A typed day turns the quote off and on. A new load then would turn the button off under the press. */
        enabled: isEditing && day !== '',
        staleTime: Infinity,
        refetchOnWindowFocus: 'always',
      },
    ),
  );
  const reason = isRefusal(quote.error) ? quote.error.message : undefined;
  if (reason && reason !== refused) setRefused(reason);
  const refetchUnpaid = unpaid.refetch;
  useEffect(() => {
    if (isRefusal(quote.error)) void refetchUnpaid();
  }, [quote.error, refetchUnpaid]);
  const total = !unpaid.data
    ? undefined
    : !chosen.length
      ? '0.00'
      : quote.isSuccess && !quote.isFetching
        ? quote.data.value
        : undefined;
  const coming = chosen.filter((row) => !row.isGiven).length;
  const canSave =
    isEditing && Boolean(unpaid.data?.length) && (!day || total !== undefined);
  const isDirty =
    day !== startDay ||
    method !== 'CASH' ||
    (unpaid.data ?? []).some((row) => ids.has(row.id) !== isDue(row));
  const { isBlocked, proceed, reset } = useLeaveCheck({
    isDirty,
    isPending: !isEditing,
  });
  const needsClass = isSent && !chosen.length && Boolean(unpaid.data?.length);
  return (
    <>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setIsSent(true);
          if (!day || !chosen.length || total === undefined) {
            focusFirstError(event.currentTarget);
            return;
          }
          setRefused(undefined);
          create.mutate(
            {
              teacherId: id,
              classSessionIds: [...ids],
              date: instant(day),
              paymentMethod: method,
            },
            {
              onSuccess: () => {
                toast.success(
                  `Pagaste ${moneyText(total)} a ${fullName(teacher)} por ${classesText(chosen.length)}.`,
                );
                document.getElementById('contenido')?.focus();
                const mes = day.slice(0, 7);
                /** The history of the page would show the month without the payment. */
                queryClient.removeQueries(trpc.teachers.history.queryFilter());
                void navigate({
                  to: '/profesores/$id',
                  params: { id },
                  search: { mes: mes === thisMonth() ? undefined : mes },
                  replace: true,
                  ignoreBlocker: true,
                });
              },
            },
          );
        }}
        className="flex grow flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr]"
      >
        <div className="flex flex-col gap-6 px-4 py-6 lg:col-start-2 lg:row-start-1 lg:border-b lg:px-6">
          <DayField
            label="Fecha del pago"
            value={day}
            onChange={setDay}
            error={isSent && !day ? 'Elegí una fecha.' : undefined}
          />
          <MethodField value={method} onChange={setMethod} />
        </div>
        <section
          aria-label="Clases sin pagar"
          className="min-w-0 max-lg:grow lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:border-r"
        >
          <div className="px-4 lg:px-6">
            {unpaid.error && (
              <ErrorState
                isRetrying={unpaid.isFetching}
                onRetry={() => void unpaid.refetch()}
              >
                {errorText(unpaid.error)}
              </ErrorState>
            )}
            {unpaid.isPending && !unpaid.error && (
              <Skeleton className="flex flex-col gap-3 py-4">
                <Bone className="w-1/2" />
                <Bone className="w-2/3" />
                <Bone className="w-1/3" />
              </Skeleton>
            )}
            {unpaid.data?.length === 0 && (
              <EmptyState>No tiene clases sin pagar.</EmptyState>
            )}
          </div>
          {unpaid.data && (
            <UnpaidClasses
              rows={unpaid.data}
              chosen={ids}
              errorId={needsClass ? classErrorId : undefined}
              onChoose={(changed, isOn) => {
                if (!isEditing) return;
                create.reset();
                setRefused(undefined);
                const next = new Set(ids);
                for (const one of changed)
                  if (isOn) next.add(one);
                  else next.delete(one);
                setTouched(next);
              }}
            />
          )}
        </section>
        <div className="sticky bottom-0 z-2 flex flex-col gap-3 border-t bg-background p-4 lg:top-0 lg:bottom-auto lg:col-start-2 lg:row-start-2 lg:self-start lg:border-t-0 lg:px-6">
          <div
            role="status"
            className="flex items-baseline justify-between gap-3"
          >
            <span className="text-sm">
              {unpaid.data && classesText(chosen.length)}
              {coming > 0 && (
                <b className="block">
                  {coming} {coming === 1 ? 'futura' : 'futuras'}
                </b>
              )}
            </span>
            {quote.isError && !isRefusal(quote.error) && chosen.length ? (
              <ErrorState
                isRetrying={quote.isFetching}
                onRetry={() => void quote.refetch()}
              >
                {errorText(quote.error)}
              </ErrorState>
            ) : (
              <b className="text-2xl">
                <Money value={total} />
              </b>
            )}
          </div>
          {needsClass && (
            <ErrorText id={classErrorId}>Elegí al menos una clase.</ErrorText>
          )}
          <ErrorText>{refused ?? errorText(create.error)}</ErrorText>
          <div className="flex gap-3">
            <Button
              variant="outline"
              disabled={!isEditing}
              onClick={() =>
                void navigate({ to: '/profesores/$id', params: { id } })
              }
            >
              Cancelar
            </Button>
            <Button type="submit" className="grow" disabled={!canSave}>
              {create.isPending ? 'Registrando…' : 'Registrar pago'}
            </Button>
          </div>
        </div>
      </form>
      <DiscardDialog
        open={isBlocked}
        onClose={() => reset?.()}
        onConfirm={() => proceed?.()}
      >
        El pago no se registró.
      </DiscardDialog>
    </>
  );
}

function PageContent({ id }: { id: string }) {
  const {
    data: teacher,
    error,
    isRefetching,
    refetch,
  } = useQuery(trpc.teachers.single.queryOptions({ id }, { gcTime: 0 }));
  if (!teacher && isRefusal(error)) return <PersonMissing to="/profesores" />;
  return (
    <div className="flex w-full grow flex-col">
      <div className="flex flex-col border-b px-4 pt-2 pb-4 lg:px-6">
        <Link
          to="/profesores/$id"
          params={{ id }}
          activeOptions={{ exact: true }}
          className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold underline-offset-4 hover:underline lg:min-h-10"
        >
          <ArrowLeft aria-hidden className="size-4" />
          {teacher ? fullName(teacher) : 'Profesor'}
        </Link>
        <PageHeader title="Registrar pago" />
      </div>
      {teacher ? (
        <Payment teacher={teacher} />
      ) : error ? (
        <div className="px-4 lg:px-6">
          <ErrorState isRetrying={isRefetching} onRetry={() => void refetch()}>
            {errorText(error)}
          </ErrorState>
        </div>
      ) : (
        <Skeleton className="flex flex-col gap-3 p-4 lg:p-6">
          <Bone className="w-1/2" />
          <Bone className="w-2/3" />
        </Skeleton>
      )}
    </div>
  );
}

function TeacherPaymentPage() {
  const { id } = Route.useParams();
  /** The server answers an id that is not a UUID with JSON, not with a text. */
  return z.uuid().safeParse(id).success ? (
    <PageContent key={id} id={id} />
  ) : (
    <PersonMissing to="/profesores" />
  );
}

export const Route = createFileRoute('/profesores/$id_/pago')({
  component: TeacherPaymentPage,
});
