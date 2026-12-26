import { cn } from 'cn';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { owes } from '../../components/charge-sheet.tsx';
import { Ledger, LedgerTotals, type Column } from '../../components/ledger.tsx';
import { ListSkeleton } from '../../components/person-list.tsx';
import { EmptyState, ErrorState } from '../../components/states.tsx';
import {
  StudentDialogs,
  StudentMenu,
  type OpenStudentDialog,
  type Student,
} from '../../components/student-actions.tsx';
import { Button } from '../../components/ui/button.tsx';
import {
  DateText,
  DebtMark,
  Hours,
  Money,
  PersonName,
} from '../../components/values.tsx';
import {
  ageText,
  fullName,
  instant,
  moneyText,
  monthName,
  studentsText,
  thisMonth,
} from '../../format.ts';
import { errorText, trpc } from '../../trpc.ts';

const side = 'px-4 lg:px-6';

/** An amount with its hours. It reads the hours, because a small debt can cost 0. */
function Share({ amount, length }: { amount: number; length: number }) {
  if (length === 0)
    return (
      <>
        <span aria-hidden className="text-muted-foreground">
          –
        </span>
        <span className="sr-only">nada</span>
      </>
    );
  return (
    <span className="flex flex-col items-end min-[90rem]:flex-row-reverse min-[90rem]:items-baseline min-[90rem]:gap-4">
      <Money value={amount} />{' '}
      <span className="text-sm text-muted-foreground">
        <Hours value={length} />
      </span>
    </span>
  );
}

const given = (s: Student) => ({
  amount: Number(s.debtAmount) - Number(s.comingDebtAmount),
  length: Number(s.debtHours) - Number(s.comingDebtHours),
});

const sumOf = (rows: Student[], key: 'debtAmount' | 'comingDebtAmount') =>
  rows.reduce((total, s) => total + Number(s[key]), 0);
const givenSum = (rows: Student[]) =>
  sumOf(rows, 'debtAmount') - sumOf(rows, 'comingDebtAmount');

const columnsOf = (
  onOpen: (open: OpenStudentDialog) => void,
): Column<Student>[] => [
  {
    head: 'Alumno',
    cell: (s) => (
      <>
        <Link
          to="/alumnos/$id"
          params={{ id: s.id }}
          className={cn(
            'inline-flex min-h-11 items-center underline-offset-4 hover:underline lg:min-h-0',
            !s.isActive && 'text-muted-foreground',
          )}
        >
          <PersonName person={s} />
        </Link>{' '}
        {!s.isActive && (
          <span className="text-sm font-semibold text-muted-foreground">
            Inactivo
          </span>
        )}
      </>
    ),
  },
  {
    head: 'Debe desde',
    className:
      'lg:w-28 min-[90rem]:w-52 max-lg:col-start-1 max-lg:text-sm max-lg:text-muted-foreground',
    cell: ({ debtSince }) => {
      const age = debtSince && ageText(debtSince);
      return (
        <>
          <span className="lg:hidden">Desde </span>
          {debtSince && <DateText date={debtSince} />}
          {age && (
            <>
              <span className="lg:hidden">, </span>{' '}
              <span className="text-sm text-muted-foreground lg:block min-[90rem]:ml-2 min-[90rem]:inline">
                {age}
              </span>
            </>
          )}
        </>
      );
    },
  },
  {
    head: 'Clases dadas',
    className: 'lg:w-32 text-right max-lg:hidden min-[90rem]:w-56',
    cell: (s) => <Share {...given(s)} />,
    subtotal: (rows) => <Money value={givenSum(rows)} />,
  },
  {
    head: 'Clases futuras',
    className:
      'lg:w-32 text-right max-lg:col-start-1 max-lg:text-left max-lg:text-sm min-[90rem]:w-56 lg:border-r-2 lg:border-r-axis lg:pr-4',
    cell: (s) => (
      <>
        <div className="text-muted-foreground max-lg:hidden">
          <Share
            amount={Number(s.comingDebtAmount)}
            length={Number(s.comingDebtHours)}
          />
        </div>
        {Number(s.comingDebtHours) > 0 && (
          <span className="text-muted-foreground lg:hidden">
            {given(s).length === 0
              ? 'todo de clases futuras'
              : `incluye ${moneyText(s.comingDebtAmount)} de clases futuras`}
          </span>
        )}
      </>
    ),
    subtotal: (rows) => (
      <span className="text-muted-foreground">
        <Money value={sumOf(rows, 'comingDebtAmount')} />
      </span>
    ),
  },
  {
    head: 'Deuda completa',
    className:
      'lg:w-40 text-right max-lg:col-start-2 max-lg:row-start-1 max-lg:self-center',
    cell: (s) => (
      <DebtMark hideWord="lg">
        <Money value={s.debtAmount} />
      </DebtMark>
    ),
    subtotal: (rows) => (
      <span className="px-1.5">
        <Money value={sumOf(rows, 'debtAmount')} />
      </span>
    ),
  },
  {
    head: 'Acciones',
    isHeadHidden: true,
    className:
      'lg:w-32 lg:last:pr-2 min-[90rem]:w-36 min-[90rem]:last:pr-6 max-lg:col-start-2 max-lg:row-start-2 max-lg:row-span-2',
    cell: (s) => (
      <div className="flex items-center justify-end max-lg:-mr-3 max-lg:gap-1">
        <Button
          variant="outline"
          size="sm"
          aria-label={`Cobrar a ${fullName(s)}`}
          onClick={() => onOpen({ type: 'charge', student: s })}
        >
          Cobrar
        </Button>
        <StudentMenu
          student={s}
          onOpen={(type) => onOpen({ type, student: s })}
        />
      </div>
    ),
  },
];

function ToCharge() {
  const sectionRef = useRef<HTMLElement>(null);
  const list = useQuery(trpc.students.list.queryOptions());
  /** The sort is stable, so equal dates keep the order by surname. */
  const rows = list.data
    ?.filter(owes)
    .toSorted((a, b) => Number(a.debtSince) - Number(b.debtSince));
  const [open, setOpen] = useState<OpenStudentDialog>();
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
  const start = Number(instant(`${month}-01`));
  const groups = [
    {
      title: `Deben desde antes de ${monthName(month)}`,
      rows: rows?.filter((s) => Number(s.debtSince) < start) ?? [],
    },
    {
      title: `Deben desde ${monthName(month)}`,
      rows: rows?.filter((s) => Number(s.debtSince) >= start) ?? [],
    },
  ].map((group) => ({ ...group, note: studentsText(group.rows.length) }));
  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label="Por cobrar"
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
              label: 'Total por cobrar',
              value: rows && sumOf(rows, 'debtAmount'),
              note: rows && studentsText(rows.length),
            },
            {
              label: 'De clases dadas',
              value: rows && givenSum(rows),
            },
            {
              label: 'De clases futuras',
              value: rows && sumOf(rows, 'comingDebtAmount'),
            },
          ]}
        />
      )}
      {list.isPending && <ListSkeleton />}
      {rows?.length === 0 && (
        <div className={side}>
          <EmptyState>Nadie debe nada.</EmptyState>
        </div>
      )}
      {rows && rows.length > 0 && (
        <Ledger
          caption="Alumnos con deuda, del más antiguo al más nuevo"
          columns={columnsOf(setOpen)}
          groups={groups}
        />
      )}
      {open && <StudentDialogs open={open} onClose={close} />}
    </section>
  );
}

export const Route = createFileRoute('/caja/por-cobrar')({
  component: ToCharge,
});
