import { skipToken, useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import { PageHeader } from '../../components/page-header.tsx';
import { PersonMissing } from '../../components/person-page-states.tsx';
import {
  Bone,
  EmptyState,
  ErrorState,
  Skeleton,
} from '../../components/states.tsx';
import { isDue, UnpaidClasses } from '../../components/unpaid-classes.tsx';
import { Money } from '../../components/values.tsx';
import { classesText, fullName } from '../../format.ts';
import { errorText, isRefusal, trpc } from '../../trpc.ts';

/** The choice starts as the classes that are due now. Until the user changes it, `touched` is undefined. */
function Payment({ id }: { id: string }) {
  const [touched, setTouched] = useState<ReadonlySet<string>>();
  const unpaid = useQuery(
    trpc.classSessions.unpaid.queryOptions({ teacherId: id }, { gcTime: 0 }),
  );
  /** A class that left the list is never in the choice. */
  const chosen = (unpaid.data ?? []).filter((row) =>
    touched ? touched.has(row.id) : isDue(row),
  );
  const ids = new Set(chosen.map((row) => row.id));
  const quote = useQuery(
    trpc.teacherPayments.quote.queryOptions(
      chosen.length ? { teacherId: id, classSessionIds: [...ids] } : skipToken,
      { gcTime: 0 },
    ),
  );
  const total = !unpaid.data
    ? undefined
    : !chosen.length
      ? '0.00'
      : quote.isSuccess && !quote.isFetching
        ? quote.data.value
        : undefined;
  const coming = chosen.filter((row) => !row.isGiven).length;
  return (
    <div className="flex grow flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr]">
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
            onChoose={(changed, isOn) => {
              const next = new Set(ids);
              for (const one of changed)
                if (isOn) next.add(one);
                else next.delete(one);
              setTouched(next);
            }}
          />
        )}
      </section>
      <div className="sticky bottom-0 z-2 border-t bg-background p-4 lg:top-0 lg:bottom-auto lg:col-start-2 lg:row-start-2 lg:self-start lg:border-t-0 lg:px-6">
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
          {quote.isError && chosen.length ? (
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
      </div>
    </div>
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
        <Payment id={id} />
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
