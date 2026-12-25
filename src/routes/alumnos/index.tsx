import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { z } from 'zod';
import {
  Band,
  bodyCell,
  Fact,
  Filters,
  headCell,
  initials,
  ListHeader,
  ListSkeleton,
  SearchField,
  SortButton,
  SummaryStrip,
} from '../../components/person-list.tsx';
import { ChargeSheet, owes } from '../../components/charge-sheet.tsx';
import { EmptyState, ErrorState } from '../../components/states.tsx';
import {
  DeleteStudent,
  StudentMenu,
  StudentSheet,
  type Student,
  type StudentDialog,
} from '../../components/student-actions.tsx';
import { Button } from '../../components/ui/button.tsx';
import {
  DebtMark,
  HourBar,
  Hours,
  Money,
  PersonName,
} from '../../components/values.tsx';
import { fullName, matches, moneyText } from '../../format.ts';
import { errorText, trpc } from '../../trpc.ts';

const side = 'px-4 lg:px-6';

const filters = {
  todos: { label: 'Todos', is: () => true },
  deuda: { label: 'Con deuda', is: owes },
  'sin-horas': {
    label: 'Sin horas',
    is: (s: Student) => s.isActive && !owes(s) && Number(s.balance) === 0,
  },
  inactivos: { label: 'Inactivos', is: (s: Student) => !s.isActive },
};
type Filter = keyof typeof filters;

const sumOf = (
  students: Student[] | undefined,
  key: 'balance' | 'debtHours' | 'debtAmount' | 'comingDebtAmount',
) => students?.reduce((total, student) => total + Number(student[key]), 0);

/** The larger debt first, then the more hours. */
const byDebt = (a: Student, b: Student) =>
  Number(b.debtAmount) - Number(a.debtAmount) ||
  Number(b.debtHours) - Number(a.debtHours);

function StudentRow({
  student,
  letter,
  max,
  onOpen,
}: {
  student: Student;
  letter: string;
  max: number;
  onOpen: (type: StudentDialog) => void;
}) {
  const { isActive, course } = student;
  const isDebtor = owes(student);
  const coming = Number(student.comingDebtAmount);
  const balance = Number(student.balance);
  return (
    <tr
      role="row"
      className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-1 border-b py-2.5 pr-1 pl-4 hover:bg-accent lg:table-row lg:p-0"
    >
      <td
        aria-hidden
        role="cell"
        className="hidden pl-6 text-sm font-bold text-muted-foreground lg:table-cell"
      >
        {letter}
      </td>
      <th
        scope="row"
        role="rowheader"
        className={`${bodyCell} text-left font-normal lg:h-11 lg:py-1.5 lg:pr-4 ${isActive ? '' : 'text-muted-foreground'}`}
      >
        <Link
          to="/alumnos/$id"
          params={{ id: student.id }}
          className="underline-offset-4 hover:underline max-lg:flex max-lg:min-h-11 max-lg:scroll-mt-20 max-lg:items-center lg:mr-2"
        >
          <PersonName person={student} />
        </Link>{' '}
        <span className="text-sm wrap-anywhere text-muted-foreground max-lg:block">
          {!isActive && <span className="font-semibold">Inactivo</span>}
          {!isActive && course && ' · '}
          {course}
        </span>
      </th>
      <td
        role="cell"
        className={`${bodyCell} text-right lg:py-1.5 ${isDebtor ? '' : 'max-lg:hidden'}`}
      >
        {isDebtor && (
          <>
            <DebtMark hideWord>
              <Money value={student.debtAmount} />
            </DebtMark>
            {coming > 0 && (
              <span className="block pr-1.5 text-sm text-muted-foreground max-lg:hidden">
                {coming === Number(student.debtAmount)
                  ? 'todo de clases futuras'
                  : `${moneyText(coming)} de futuras`}
              </span>
            )}
            <span className="block pr-1.5 text-sm font-semibold lg:hidden">
              debe <Hours value={student.debtHours} />
            </span>
          </>
        )}
      </td>
      <td
        role="cell"
        className={`${bodyCell} hidden border-r-2 border-r-axis lg:table-cell`}
      >
        {isDebtor && (
          <span className="flex items-center justify-end gap-2 pr-3">
            <HourBar value={student.debtHours} max={max} isDebt />
            <span className="w-18 text-right font-semibold">
              <Hours value={student.debtHours} />
            </span>
          </span>
        )}
      </td>
      <td
        role="cell"
        className={`${bodyCell} text-right lg:text-left ${isDebtor ? 'max-lg:hidden' : ''}`}
      >
        {balance > 0 ? (
          <span className="flex items-center gap-2 max-lg:justify-end lg:pl-1">
            <span className="text-right lg:w-18">
              <Hours value={balance} />
              <span className="block text-sm text-muted-foreground lg:hidden">
                a favor
              </span>
            </span>
            <HourBar value={balance} max={max} />
          </span>
        ) : (
          !isDebtor && (
            <span className="text-sm text-muted-foreground lg:pl-4">
              Sin horas
            </span>
          )
        )}
      </td>
      <td role="cell" className={`${bodyCell} lg:pr-5`}>
        <span className="flex items-center justify-end gap-1 max-lg:[&_button]:scroll-mt-20">
          {isDebtor && (
            <Button
              variant="outline"
              size="sm"
              aria-label={`Cobrar a ${fullName(student)}`}
              className="max-lg:hidden"
              onClick={() => onOpen('charge')}
            >
              Cobrar
            </Button>
          )}
          <StudentMenu student={student} onOpen={onOpen} />
        </span>
      </td>
    </tr>
  );
}

/** The totals of the whole academy, not of the rows that a search leaves. */
function Totals({ students }: { students?: Student[] }) {
  const total = sumOf(students, 'debtAmount');
  const coming = sumOf(students, 'comingDebtAmount');
  return (
    <SummaryStrip>
      <Fact label="Activos">
        {students?.filter((student) => student.isActive).length ?? '—'}
      </Fact>
      <Fact label="Con deuda">{students?.filter(owes).length ?? '—'}</Fact>
      <Fact
        label="Total por cobrar"
        note={
          coming ? `incluye ${moneyText(coming)} de clases futuras` : undefined
        }
      >
        {total ? (
          <span className="-ml-1.5">
            <DebtMark hideWord>
              <Money value={total} />
            </DebtMark>
          </span>
        ) : (
          <Money value={total} />
        )}
      </Fact>
      <Fact label="Horas que deben">
        <Hours value={sumOf(students, 'debtHours')} />
      </Fact>
      <Fact label="Horas a favor">
        <Hours value={sumOf(students, 'balance')} />
      </Fact>
    </SummaryStrip>
  );
}

function Students() {
  const [open, setOpen] = useState<
    { type: 'create' } | { type: StudentDialog; student: Student }
  >();
  const listRef = useRef<HTMLElement>(null);
  const list = useQuery(trpc.students.list.queryOptions());
  const { buscar = '', filtro = 'todos', orden } = Route.useSearch();
  const navigate = Route.useNavigate();
  const setSearch = (
    change: {
      buscar?: string;
      filtro?: Exclude<Filter, 'todos'>;
      orden?: 'deuda';
    },
    replace = false,
  ) =>
    navigate({
      search: (old) => ({ ...old, ...change }),
      replace,
      resetScroll: false,
    });
  const found = list.data?.filter((student) =>
    matches(fullName(student), buscar),
  );
  const shown = found?.filter(filters[filtro].is);
  const students = orden ? shown?.toSorted(byDebt) : shown;
  /** One scale for both sides and for every search. */
  const max = Math.max(
    1,
    ...(list.data ?? []).flatMap((s) => [
      Number(s.balance),
      Number(s.debtHours),
    ]),
  );
  const letters = initials(students ?? []);
  const debtors = list.data?.filter(owes).length;
  /** A dialog that fades out calls this after a newer one opened, so it clears only its own. */
  const close = () => {
    setOpen((now) => (now === open ? undefined : now));
    /** A write can take away the row that had the focus, and with no fade the dialog finds no other place for it. */
    setTimeout(() => {
      if (document.activeElement === document.body)
        listRef.current?.focus({ preventScroll: true });
    });
  };
  const count = students?.length;

  return (
    <section className="flex w-full flex-col pb-4">
      <ListHeader
        title="Alumnos"
        search={
          <SearchField
            label="Buscar alumnos"
            value={buscar}
            onChange={(text) => setSearch({ buscar: text || undefined }, true)}
          />
        }
        filters={
          <Filters
            label="Filtrar alumnos"
            value={filtro}
            onChange={(next) =>
              setSearch({ filtro: next === 'todos' ? undefined : next })
            }
            items={Object.entries(filters).map(([value, { label, is }]) => ({
              value: value as Filter,
              label,
              count: found?.filter(is).length,
            }))}
          />
        }
        action={
          <Button
            className="max-lg:px-3"
            onClick={() => setOpen({ type: 'create' })}
          >
            <Plus aria-hidden />
            <span>
              Agregar<span className="max-lg:sr-only"> alumno</span>
            </span>
          </Button>
        }
      />
      <section
        ref={listRef}
        tabIndex={-1}
        aria-label="Lista de alumnos"
        className="outline-none"
      >
        <Totals students={list.data} />
        {list.error && (
          <div className={side}>
            <ErrorState
              onRetry={() => {
                listRef.current?.focus({ preventScroll: true });
                void list.refetch();
              }}
              isRetrying={list.isFetching}
            >
              {errorText(list.error)}
            </ErrorState>
          </div>
        )}
        {list.isPending && <ListSkeleton />}
        {students?.length === 0 && (
          <div className={side}>
            {list.data?.length ? (
              <EmptyState
                action={
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearch({ buscar: undefined, filtro: undefined });
                      listRef.current?.focus({ preventScroll: true });
                    }}
                  >
                    Limpiar filtros
                  </Button>
                }
              >
                {buscar.trim()
                  ? `No hay alumnos con “${buscar}”.`
                  : 'No hay alumnos en este filtro.'}
              </EmptyState>
            ) : (
              <EmptyState
                action={
                  <Button onClick={() => setOpen({ type: 'create' })}>
                    Agregar alumno
                  </Button>
                }
              >
                Todavía no hay alumnos.
              </EmptyState>
            )}
          </div>
        )}
        {students && students.length > 0 && (
          <>
            <Band
              sort="Mayor deuda primero"
              isOn={!!orden}
              onSort={() => setSearch({ orden: orden ? undefined : 'deuda' })}
            >
              {debtors === 0
                ? 'Nadie debe'
                : debtors === 1
                  ? 'Debe 1'
                  : `Deben ${debtors}`}{' '}
              <span className="block text-base font-bold">
                <Money value={sumOf(list.data, 'debtAmount')} />
              </span>
            </Band>
            <table
              role="table"
              className="block w-full border-separate border-spacing-0 lg:table lg:table-fixed"
            >
              <caption className="sr-only">
                Alumnos, con lo que deben y sus horas
              </caption>
              <thead role="rowgroup" className="hidden lg:table-header-group">
                <tr role="row">
                  <td aria-hidden className={`${headCell} w-14`} />
                  <th
                    role="columnheader"
                    aria-sort={orden ? undefined : 'ascending'}
                    className={`${headCell} text-left`}
                  >
                    <SortButton
                      isOn={!orden}
                      onClick={() => setSearch({ orden: undefined })}
                    >
                      Alumno
                    </SortButton>
                  </th>
                  <th
                    role="columnheader"
                    aria-sort={orden ? 'descending' : undefined}
                    className={`${headCell} w-44 pr-1.5 text-right xl:w-48`}
                  >
                    <SortButton
                      isOn={!!orden}
                      onClick={() => setSearch({ orden: 'deuda' })}
                    >
                      Debe
                    </SortButton>
                  </th>
                  <th
                    role="columnheader"
                    className={`${headCell} w-26 border-r-2 border-r-axis pr-3 text-right xl:w-48`}
                  >
                    Horas que debe
                  </th>
                  <th
                    role="columnheader"
                    className={`${headCell} w-26 pl-3 text-left xl:w-48`}
                  >
                    Horas a favor
                  </th>
                  <th
                    role="columnheader"
                    className={`${headCell} w-36 xl:w-40`}
                  >
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="block lg:table-row-group">
                {students.map((student, i) => (
                  <StudentRow
                    key={student.id}
                    student={student}
                    letter={orden ? '' : letters[i]!}
                    max={max}
                    onOpen={(type) => setOpen({ type, student })}
                  />
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
      <p role="status" className="sr-only">
        {count !== undefined &&
          `${count} ${count === 1 ? 'alumno' : 'alumnos'} en la lista`}
      </p>
      {open?.type === 'create' && <StudentSheet key="create" onClose={close} />}
      {open?.type === 'charge' && (
        <ChargeSheet
          key={`charge-${open.student.id}`}
          student={open.student}
          onClose={close}
        />
      )}
      {open?.type === 'edit' && (
        <StudentSheet
          key={`edit-${open.student.id}`}
          student={open.student}
          onClose={close}
        />
      )}
      {open?.type === 'delete' && (
        <DeleteStudent
          key={`delete-${open.student.id}`}
          student={open.student}
          onClose={close}
        />
      )}
    </section>
  );
}

export const Route = createFileRoute('/alumnos/')({
  validateSearch: z.object({
    buscar: z.string().optional().catch(undefined),
    filtro: z
      .enum(['deuda', 'sin-horas', 'inactivos'])
      .optional()
      .catch(undefined),
    orden: z.enum(['deuda']).optional().catch(undefined),
  }),
  component: Students,
});
