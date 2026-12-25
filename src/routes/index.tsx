import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import type { inferRouterOutputs } from '@trpc/server';
import { format } from 'date-fns';
import type { ReactNode } from 'react';
import { ValidationError } from '../components/form/validation-error.tsx';
import { PageHeader } from '../components/page-header.tsx';
import { Spinner } from '../components/spinner.tsx';
import type { AppRouter } from '../server/router/index.ts';
import { errorText, trpc } from '../trpc.ts';

type Debtor = inferRouterOutputs<AppRouter>['analytics']['debtors'][number];

function Card({
  title,
  query,
  children,
}: {
  title: string;
  query: { isPending: boolean; error: unknown };
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col items-center gap-2 rounded-md border border-gray-300 p-3 shadow-sm"
    >
      <h2 className="text-slate-500">{title}</h2>
      {query.isPending && <Spinner />}
      <ValidationError message={errorText(query.error)} />
      {children}
    </section>
  );
}

const features = tableFeatures({});
const column = createColumnHelper<typeof features, Debtor>();
const columns = column.columns([
  column.accessor((debtor) => `${debtor.lastName} ${debtor.name}`, {
    id: 'name',
    header: 'Alumno',
    cell: ({ row, getValue }) => (
      <Link
        to="/alumnos/$id"
        params={{ id: row.original.id }}
        className="text-blue-800 underline"
      >
        {getValue()}
      </Link>
    ),
  }),
  column.accessor('debtAmount', {
    header: 'Deuda',
    cell: ({ getValue }) => `$ ${getValue()}`,
  }),
]);

/** The table needs the same list on each render. */
const noDebtors: Debtor[] = [];

function DebtorsCard() {
  const debtors = useQuery(trpc.analytics.debtors.queryOptions());
  const table = useTable({
    features,
    columns,
    data: debtors.data ?? noDebtors,
    getRowId: (row) => row.id,
  });
  return (
    <Card title="Deudores" query={debtors}>
      {debtors.data?.length === 0 && (
        <p className="italic">¡Enhorabuena! ¡No tenés deudores!</p>
      )}
      {Boolean(debtors.data?.length) && (
        <table className="w-full">
          <thead className="bg-primary-200">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => (
                  <th
                    key={header.id}
                    scope="col"
                    className="p-1 text-left last:text-right"
                  >
                    <table.FlexRender header={header} />
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                className="odd:bg-primary-50 even:bg-primary-100"
              >
                {row.getAllCells().map((cell) => (
                  <td
                    key={cell.id}
                    className="p-1 wrap-anywhere last:text-right last:whitespace-nowrap"
                  >
                    <table.FlexRender cell={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function UpcomingClassesCard() {
  const classes = useQuery(trpc.analytics.upcomingClasses.queryOptions());
  return (
    <Card title="Próximas clases" query={classes}>
      {classes.data?.length === 0 && (
        <p className="italic">No hay ninguna clase agendada</p>
      )}
      {Boolean(classes.data?.length) && (
        <ul
          tabIndex={0}
          aria-label="Lista de próximas clases"
          className="flex max-h-96 w-full flex-col gap-2 overflow-auto"
        >
          {classes.data?.map((row) => (
            <li
              key={row.id}
              className="flex items-center justify-between gap-3 rounded-lg bg-primary-100/50 px-3 py-2"
            >
              <div className="min-w-0 wrap-anywhere">
                <p>{format(row.date, 'dd/MM/yyyy HH:mm')}</p>
                <p>
                  {row.teacherLastName} {row.teacherName}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p>{row.hours} h</p>
                <p>
                  {row.studentCount}{' '}
                  {row.studentCount === 1 ? 'alumno' : 'alumnos'}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function RevenueCard() {
  const month = format(new Date(), 'yyyy-MM');
  const revenue = useQuery(trpc.analytics.revenue.queryOptions({ month }));
  return (
    <Card title="Recaudación en el mes" query={revenue}>
      {revenue.data && (
        <dl className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-center">
          <div>
            <dt className="text-slate-500">Total recaudado</dt>
            <dd className="text-xl font-bold">$ {revenue.data.value}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Total horas</dt>
            <dd className="text-xl font-bold">{revenue.data.hours} h</dd>
          </div>
        </dl>
      )}
    </Card>
  );
}

function Dashboard() {
  return (
    <div className="flex flex-col gap-4 p-4">
      <PageHeader title="Hoy" />
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <DebtorsCard />
        <UpcomingClassesCard />
        <RevenueCard />
      </div>
    </div>
  );
}

export const Route = createFileRoute('/')({ component: Dashboard });
