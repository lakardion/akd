import { cn } from 'cn';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useRef } from 'react';
import {
  Ledger,
  Nothing,
  Share,
  type Column,
} from '../../components/ledger.tsx';
import { ListSkeleton } from '../../components/person-list.tsx';
import { EmptyState, ErrorState } from '../../components/states.tsx';
import { hasUnpaid, type Teacher } from '../../components/teacher-actions.tsx';
import { DateText, PersonName } from '../../components/values.tsx';
import { addMonths, classesText, monthName, thisMonth } from '../../format.ts';
import { errorText, trpc } from '../../trpc.ts';

const side = 'px-4 lg:px-6';

/** An amount with its classes. On a phone the label names it, and no classes show nothing. */
function Classes({
  amount,
  count,
  label,
  className,
  labelClass,
}: {
  amount: string;
  count: number;
  label: string;
  className?: string;
  labelClass?: string;
}) {
  if (count === 0)
    return (
      <span className="max-lg:hidden">
        <Nothing />
      </span>
    );
  return (
    <div className={cn('flex justify-between gap-3 lg:block', className)}>
      <span className={cn('lg:hidden', labelClass)}>{label}</span>{' '}
      <Share amount={amount} note={classesText(count)} />
    </div>
  );
}

const columnsOf = (last: string): Column<Teacher>[] => [
  {
    head: 'Profesor',
    cell: (t) => (
      <>
        <Link
          to="/profesores/$id"
          params={{ id: t.id }}
          className={cn(
            'inline-flex min-h-11 items-center underline-offset-4 hover:underline lg:min-h-0',
            !t.isActive && 'text-muted-foreground',
          )}
        >
          <PersonName person={t} />
        </Link>{' '}
        {!t.isActive && (
          <span className="text-sm font-semibold text-muted-foreground">
            Inactivo
          </span>
        )}
      </>
    ),
  },
  {
    head: 'Sin pagar desde',
    className: 'lg:w-28 min-[90rem]:w-36 max-lg:hidden',
    cell: ({ unpaidSince }) => unpaidSince && <DateText date={unpaidSince} />,
  },
  {
    head: 'Clases dadas',
    className:
      'lg:w-32 min-[90rem]:w-56 text-right max-lg:col-span-2 max-lg:row-start-3',
    cell: (t) => (
      <Classes
        amount={t.givenAmount}
        count={t.givenClasses}
        label={`${classesText(t.givenClasses)} ${t.givenClasses === 1 ? 'dada' : 'dadas'}`}
        labelClass="font-normal"
        className={cn('font-bold', t.dueClasses > 0 && 'max-lg:font-normal')}
      />
    ),
  },
  {
    head: 'Clases futuras',
    className:
      'lg:w-32 min-[90rem]:w-56 text-right max-lg:col-span-2 max-lg:row-start-4 lg:border-r-2 lg:border-r-axis lg:pr-4',
    cell: (t) => (
      <Classes
        amount={t.comingAmount}
        count={t.comingClasses}
        label={`${classesText(t.comingClasses)} ${t.comingClasses === 1 ? 'futura' : 'futuras'}`}
        className="text-muted-foreground max-lg:text-sm"
      />
    ),
  },
  {
    head: `Hasta fin de ${last}`,
    className:
      'lg:w-40 min-[90rem]:w-56 text-right max-lg:col-span-2 max-lg:row-start-2',
    cell: (t) => (
      <Classes
        amount={t.dueAmount}
        count={t.dueClasses}
        label="Para pagar ahora"
        className="font-bold"
      />
    ),
  },
];

function ToPay() {
  const sectionRef = useRef<HTMLElement>(null);
  const list = useQuery(trpc.teachers.list.queryOptions());
  const rows = list.data?.filter(hasUnpaid);
  const month = thisMonth();
  const last = monthName(addMonths(month, -1));
  const groups = [
    {
      title: 'Para pagar ahora',
      note: `clases hasta fin de ${last}`,
      rows: rows?.filter((t) => t.dueClasses > 0) ?? [],
    },
    {
      title: `Solo clases de ${monthName(month)}`,
      note: 'se pagan cuando termina el mes',
      rows: rows?.filter((t) => t.dueClasses === 0) ?? [],
    },
  ];
  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label="Por pagar"
      className="outline-none"
    >
      {list.error && (
        <div className={side}>
          <ErrorState
            onRetry={() => {
              sectionRef.current?.focus({ preventScroll: true });
              void list.refetch();
            }}
            isRetrying={list.isFetching}
          >
            {errorText(list.error)}
          </ErrorState>
        </div>
      )}
      {list.isPending && <ListSkeleton />}
      {rows?.length === 0 && (
        <div className={side}>
          <EmptyState>No hay nada para pagar.</EmptyState>
        </div>
      )}
      {rows && rows.length > 0 && (
        <Ledger
          caption="Profesores con clases sin pagar"
          columns={columnsOf(last)}
          groups={groups}
        />
      )}
    </section>
  );
}

export const Route = createFileRoute('/caja/por-pagar')({ component: ToPay });
