import { cn } from 'cn';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { ButtonLink } from '../../components/button-link.tsx';
import {
  Ledger,
  LedgerTotals,
  Nothing,
  Share,
  type Column,
} from '../../components/ledger.tsx';
import { ListSkeleton } from '../../components/person-list.tsx';
import { EmptyState, ErrorState } from '../../components/states.tsx';
import {
  hasUnpaid,
  TeacherDialogs,
  TeacherMenu,
  type OpenTeacherDialog,
  type Teacher,
} from '../../components/teacher-actions.tsx';
import { DateText, Money, PersonName } from '../../components/values.tsx';
import {
  addMonths,
  classesText,
  fullName,
  monthName,
  teachersText,
  thisMonth,
} from '../../format.ts';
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

type Part = 'given' | 'due' | 'coming';

const sumOf = (rows: Teacher[], part: Part) =>
  rows.reduce((total, t) => total + Number(t[`${part}Amount`]), 0);

/** The sum of a part, or nothing when no row has a class in it. */
function Subtotal({ rows, part }: { rows: Teacher[]; part: Part }) {
  if (rows.every((t) => t[`${part}Classes`] === 0)) return <Nothing />;
  return <Money value={sumOf(rows, part)} />;
}

const columnsOf = (
  last: string,
  onOpen: (open: OpenTeacherDialog) => void,
): Column<Teacher>[] => [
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
    subtotal: (rows) => <Subtotal rows={rows} part="given" />,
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
    subtotal: (rows) => (
      <span className="text-muted-foreground">
        <Subtotal rows={rows} part="coming" />
      </span>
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
    subtotal: (rows) => <Subtotal rows={rows} part="due" />,
  },
  {
    head: 'Acciones',
    isHeadHidden: true,
    className:
      'lg:w-32 lg:last:pr-2 min-[90rem]:w-36 min-[90rem]:last:pr-6 max-lg:col-start-2 max-lg:row-start-1',
    cell: (t) => (
      <div className="flex items-center justify-end max-lg:-mr-3 max-lg:gap-1">
        <ButtonLink
          to="/profesores/$id/pago"
          params={{ id: t.id }}
          variant="outline"
          size="sm"
          aria-label={`Pagar a ${fullName(t)}`}
        >
          Pagar
        </ButtonLink>
        <TeacherMenu
          teacher={t}
          onOpen={(type) => onOpen({ type, teacher: t })}
        />
      </div>
    ),
  },
];

function ToPay() {
  const sectionRef = useRef<HTMLElement>(null);
  const list = useQuery(trpc.teachers.list.queryOptions());
  const rows = list.data?.filter(hasUnpaid);
  const [open, setOpen] = useState<OpenTeacherDialog>();
  /** A dialog that fades out calls this after a newer one opened, so it clears only its own. */
  const close = () => {
    setOpen((now) => (now === open ? undefined : now));
    /** A write can take away the row that had the focus, and with no fade the dialog finds no other place for it. */
    setTimeout(() => {
      if (document.activeElement === document.body)
        sectionRef.current?.focus({ preventScroll: true });
    });
  };
  const month = thisMonth();
  const last = monthName(addMonths(month, -1));
  const due = rows?.filter((t) => t.dueClasses > 0) ?? [];
  const groups = [
    {
      title: 'Para pagar ahora',
      note: `clases hasta fin de ${last}`,
      rows: due,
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
      {(list.isPending || (rows && rows.length > 0)) && (
        <LedgerTotals
          items={[
            {
              label: 'Para pagar ahora',
              value: rows && sumOf(rows, 'due'),
              note:
                rows &&
                (due.length > 0
                  ? `${teachersText(due.length)}, clases hasta fin de ${last}`
                  : `Nada sin pagar hasta fin de ${last}`),
            },
            {
              label: 'Total clases dadas',
              value: rows && sumOf(rows, 'given'),
            },
            {
              label: 'Clases futuras',
              value: rows && sumOf(rows, 'coming'),
            },
          ]}
        />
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
          columns={columnsOf(last, setOpen)}
          groups={groups}
        />
      )}
      {open && <TeacherDialogs open={open} onClose={close} />}
    </section>
  );
}

export const Route = createFileRoute('/caja/por-pagar')({ component: ToPay });
