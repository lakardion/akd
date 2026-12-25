import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import type { inferRouterOutputs } from '@trpc/server';
import { Undo2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { z } from 'zod';
import { ActionsMenu } from '../../components/actions-menu.tsx';
import { Ledger, LedgerTotals, type Column } from '../../components/ledger.tsx';
import { MonthPicker } from '../../components/month-picker.tsx';
import {
  Filters,
  ListSkeleton,
  SearchField,
} from '../../components/person-list.tsx';
import { EmptyState, ErrorState } from '../../components/states.tsx';
import { Button } from '../../components/ui/button.tsx';
import {
  UndoPayment,
  UndoTeacherPayment,
} from '../../components/undo-payment.tsx';
import { DateText, Money, PersonName } from '../../components/values.tsx';
import {
  classesText,
  fullName,
  hoursText,
  isoDay,
  matches,
  methodLabels,
  moneyText,
  monthName,
  thisMonth,
} from '../../format.ts';
import type { AppRouter } from '../../server/router/index.ts';
import { monthSearch } from '../../month.ts';
import { errorText, trpc } from '../../trpc.ts';

const side = 'px-4 lg:px-6';

const filters = {
  todos: { label: 'Todos', is: () => true },
  cobros: { label: 'Cobros', is: (m: Movement) => m.type === 'in' },
  pagos: { label: 'Pagos', is: (m: Movement) => m.type === 'out' },
};
type Filter = keyof typeof filters;

type Movement = inferRouterOutputs<AppRouter>['analytics']['movements'][number];

/** What the payment was for. */
const conceptOf = (m: Movement) => {
  if (m.type === 'out') return classesText(m.classCount);
  return m.isDebtPayment
    ? `Deuda de ${hoursText(m.hours)}`
    : `${hoursText(m.hours)} a favor`;
};

/** One group for each day, the newest first, and in a day the cobros before the pagos. The band stays hidden. */
const groupsOf = (rows: Movement[]) =>
  Array.from(
    Map.groupBy(
      rows.toSorted(
        (a, b) =>
          isoDay(b.date).localeCompare(isoDay(a.date)) ||
          a.type.localeCompare(b.type),
      ),
      (m) => isoDay(m.date),
    ),
    ([title, rows]) => ({ title, isBandHidden: true, rows }),
  );

/** The amount of a payment in the column of its kind. The other column stays empty. */
const amountOf = (m: Movement, type: Movement['type']) =>
  m.type === type && (
    <span className="font-bold">
      <Money value={m.value} />
    </span>
  );

/** An item of the strip: the sum of the payments of one kind, and how many there are. */
const totalOf = (
  label: string,
  rows: Movement[] | undefined,
  type: Movement['type'],
  one: string,
) => {
  const own = rows?.filter((m) => m.type === type);
  return {
    label,
    value: own?.reduce((all, m) => all + Number(m.value), 0),
    note: own && (own.length === 1 ? `1 ${one}` : `${own.length} ${one}s`),
  };
};

const columnsOf = (onUndo: (m: Movement) => void): Column<Movement>[] => [
  {
    head: 'Fecha',
    className:
      'lg:w-34 max-lg:hidden lg:[tbody_tr:first-child>&]:font-semibold lg:[tbody_tr:not(:first-child)>&]:text-muted-foreground lg:[tbody_tr:not(:last-child)>&]:border-b-transparent',
    cell: (m) => <DateText date={m.date} />,
  },
  {
    head: 'Persona',
    isRowHead: true,
    cell: (m) => (
      <Link
        to={m.type === 'in' ? '/alumnos/$id' : '/profesores/$id'}
        params={{ id: m.personId }}
        className="inline-flex min-h-11 items-center underline-offset-4 hover:underline lg:min-h-0"
      >
        <PersonName person={m} />
      </Link>
    ),
  },
  {
    head: 'Concepto',
    className:
      'lg:w-28 min-[90rem]:w-44 max-lg:col-start-1 max-lg:text-sm max-lg:text-muted-foreground',
    cell: (m) => (
      <>
        <span className="lg:hidden">
          <b className="font-semibold text-foreground">
            {m.type === 'in' ? 'Cobro' : 'Pago'}
          </b>{' '}
          <DateText date={m.date} />
          {' · '}
        </span>
        {conceptOf(m)}
        <span className="lg:hidden">
          {' · '}
          {methodLabels[m.paymentMethod]}
        </span>
      </>
    ),
  },
  {
    head: 'Medio',
    className: 'lg:w-28 min-[90rem]:w-44 max-lg:hidden',
    cell: (m) => (
      <span className="text-muted-foreground max-[90rem]:text-sm">
        {methodLabels[m.paymentMethod]}
      </span>
    ),
  },
  {
    head: 'Cobro',
    className:
      'lg:w-32 min-[90rem]:w-52 text-right max-lg:col-start-2 max-lg:row-start-1 max-lg:self-center lg:border-r-2 lg:border-r-axis lg:pr-4',
    cell: (m) => amountOf(m, 'in'),
  },
  {
    head: 'Pago',
    className:
      'lg:w-32 min-[90rem]:w-52 text-right max-lg:col-start-2 max-lg:row-start-1 max-lg:self-center',
    cell: (m) => amountOf(m, 'out'),
  },
  {
    head: 'Acciones',
    isHeadHidden: true,
    className: 'lg:w-14 lg:last:pr-2 max-lg:col-start-2 max-lg:row-start-2',
    cell: (m) => {
      const kind = m.type === 'in' ? 'cobro' : 'pago';
      return (
        <div className="flex justify-end max-lg:-mr-3">
          <ActionsMenu
            label={`Acciones del ${kind} de ${moneyText(m.value)} de ${fullName(m)}`}
            actions={[
              {
                label: `Deshacer ${kind}`,
                icon: <Undo2 aria-hidden />,
                destructive: true,
                onSelect: () => onUndo(m),
              },
            ]}
          />
        </div>
      );
    },
  },
];

function Movements() {
  const sectionRef = useRef<HTMLElement>(null);
  const {
    mes: month = thisMonth(),
    buscar = '',
    filtro = 'todos',
  } = Route.useSearch();
  const navigate = Route.useNavigate();
  const setSearch = (
    change: {
      mes?: string;
      buscar?: string;
      filtro?: Exclude<Filter, 'todos'>;
    },
    replace = false,
  ) =>
    navigate({
      search: (old) => ({ ...old, ...change }),
      replace,
      resetScroll: false,
    });
  const setMonth = (next: string) =>
    void setSearch({ mes: next === thisMonth() ? undefined : next });
  const list = useQuery(trpc.analytics.movements.queryOptions({ month }));
  const rows = list.data;
  const found = rows?.filter((m) => matches(fullName(m), buscar));
  const shown = found?.filter(filters[filtro].is);
  const [undoing, setUndoing] = useState<Movement>();
  /** A dialog that fades out calls this after a newer one opened, so it clears only its own. */
  const close = () => {
    setUndoing((now) => (now === undoing ? undefined : now));
    /** A write can take away the row that had the focus, and with no fade the dialog finds no other place for it. */
    setTimeout(() => {
      if (document.activeElement === document.body)
        sectionRef.current?.focus({ preventScroll: true });
    });
  };
  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label="Movimientos"
      className="outline-none"
    >
      <div className="lg:flex lg:border-b">
        <div className="flex items-center justify-center px-4 py-3 max-lg:border-b lg:border-r lg:px-6">
          <MonthPicker value={month} onChange={setMonth} />
        </div>
        {(list.isPending || (rows && rows.length > 0)) && (
          <LedgerTotals
            className="lg:border-b-0"
            items={[
              totalOf('Cobros del mes', rows, 'in', 'cobro'),
              totalOf('Pagos del mes', rows, 'out', 'pago'),
            ]}
          />
        )}
      </div>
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
      {rows && rows.length > 0 && (
        <div className="flex flex-col gap-3 border-b px-4 py-3 lg:flex-row lg:items-center lg:px-6">
          <SearchField
            label="Buscar por nombre"
            value={buscar}
            onChange={(text) => setSearch({ buscar: text || undefined }, true)}
          />
          <Filters
            label="Mostrar"
            value={filtro}
            onChange={(next) =>
              setSearch({ filtro: next === 'todos' ? undefined : next })
            }
            items={(Object.keys(filters) as Filter[]).map((value) => ({
              value,
              label: filters[value].label,
              count: found?.filter(filters[value].is).length,
            }))}
          />
        </div>
      )}
      {list.isPending && <ListSkeleton />}
      {rows?.length === 0 && (
        <div className={side}>
          <EmptyState
            action={
              month !== thisMonth() && (
                <Button
                  variant="outline"
                  onClick={() => {
                    sectionRef.current?.focus({ preventScroll: true });
                    setMonth(thisMonth());
                  }}
                >
                  Ir a {monthName(thisMonth())}
                </Button>
              )
            }
          >
            No hay movimientos en {monthName(month)}.
          </EmptyState>
        </div>
      )}
      {rows && rows.length > 0 && shown?.length === 0 && (
        <div className={side}>
          <EmptyState
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setSearch({ buscar: undefined, filtro: undefined });
                  sectionRef.current?.focus({ preventScroll: true });
                }}
              >
                Limpiar filtros
              </Button>
            }
          >
            Ningún movimiento coincide.
          </EmptyState>
        </div>
      )}
      {shown && shown.length > 0 && (
        <Ledger
          caption={`Movimientos de ${monthName(month)}, primero los últimos`}
          columns={columnsOf(setUndoing)}
          groups={groupsOf(shown)}
        />
      )}
      <p role="status" className="sr-only">
        {shown &&
          `${shown.length} ${shown.length === 1 ? 'movimiento' : 'movimientos'}`}
      </p>
      {undoing?.type === 'in' && (
        <UndoPayment
          key={undoing.id}
          payment={undoing}
          student={undoing}
          onClose={close}
        />
      )}
      {undoing?.type === 'out' && (
        <UndoTeacherPayment
          key={undoing.id}
          payment={undoing}
          teacher={undoing}
          onClose={close}
        />
      )}
    </section>
  );
}

export const Route = createFileRoute('/caja/movimientos')({
  validateSearch: monthSearch.extend({
    buscar: z.string().optional().catch(undefined),
    filtro: z.enum(['cobros', 'pagos']).optional().catch(undefined),
  }),
  component: Movements,
});
