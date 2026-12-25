import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { z } from 'zod';
import { ButtonLink } from '../../components/button-link.tsx';
import {
  bodyCell,
  Fact,
  Filters,
  headCell,
  initials,
  ListHeader,
  ListSkeleton,
  SearchField,
  SummaryStrip,
} from '../../components/person-list.tsx';
import { EmptyState, ErrorState } from '../../components/states.tsx';
import {
  hasUnpaid,
  DeleteTeacher,
  TeacherMenu,
  TeacherSheet,
  type Teacher,
  type TeacherDialog,
} from '../../components/teacher-actions.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Money, PersonName } from '../../components/values.tsx';
import { fullName, matches } from '../../format.ts';
import { errorText, trpc } from '../../trpc.ts';

const side = 'px-4 lg:px-6';

/** Whether the teacher is owed for a class that was already given. */
const isOwed = (teacher: Teacher) => teacher.givenClasses > 0;

const filters = {
  todos: { label: 'Todos', is: () => true },
  'por-pagar': { label: 'Por pagar', is: isOwed },
  inactivos: { label: 'Inactivos', is: (t: Teacher) => !t.isActive },
};
type Filter = keyof typeof filters;

const sumOf = (
  teachers: Teacher[] | undefined,
  key: 'givenAmount' | 'comingAmount',
) => teachers?.reduce((total, teacher) => total + Number(teacher[key]), 0);

/** An amount with the number of classes under it. */
const Owed = ({ amount, classes }: { amount: string; classes: number }) => (
  <>
    <Money value={amount} />
    <span className="block text-sm font-normal text-muted-foreground">
      {classes === 1 ? '1 clase' : `${classes} clases`}
    </span>
  </>
);

function TeacherRow({
  teacher,
  letter,
  onOpen,
}: {
  teacher: Teacher;
  letter: string;
  onOpen: (type: TeacherDialog) => void;
}) {
  const { isActive } = teacher;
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
          to="/profesores/$id"
          params={{ id: teacher.id }}
          className="underline-offset-4 hover:underline max-lg:flex max-lg:min-h-11 max-lg:scroll-mt-20 max-lg:items-center lg:mr-2"
        >
          <PersonName person={teacher} />
        </Link>{' '}
        {!isActive && (
          <span className="text-sm font-semibold max-lg:block">Inactivo</span>
        )}
      </th>
      <td
        role="cell"
        className={`${bodyCell} text-right lg:py-1.5 lg:pr-4 ${isOwed(teacher) ? 'font-bold' : ''}`}
      >
        {isOwed(teacher) ? (
          <Owed amount={teacher.givenAmount} classes={teacher.givenClasses} />
        ) : (
          <span className="text-sm font-normal text-muted-foreground">
            Al día
          </span>
        )}
      </td>
      <td
        role="cell"
        className={`${bodyCell} hidden text-right text-muted-foreground lg:table-cell lg:py-1.5 lg:pr-4`}
      >
        {teacher.comingClasses > 0 && (
          <Owed amount={teacher.comingAmount} classes={teacher.comingClasses} />
        )}
      </td>
      <td role="cell" className={`${bodyCell} lg:pr-5`}>
        <span className="flex items-center justify-end gap-1 max-lg:[&_button]:scroll-mt-20">
          {hasUnpaid(teacher) && (
            <ButtonLink
              to="/profesores/$id"
              params={{ id: teacher.id }}
              variant="outline"
              size="sm"
              aria-label={`Pagar a ${fullName(teacher)}`}
              className="max-lg:hidden"
            >
              Pagar
            </ButtonLink>
          )}
          <TeacherMenu teacher={teacher} onOpen={onOpen} />
        </span>
      </td>
    </tr>
  );
}

/** The totals of the whole academy, not of the rows that a search leaves. */
function Totals({ teachers }: { teachers?: Teacher[] }) {
  return (
    <SummaryStrip>
      <Fact label="Activos">
        {teachers?.filter((teacher) => teacher.isActive).length ?? '—'}
      </Fact>
      <Fact label="Por pagar">{teachers?.filter(isOwed).length ?? '—'}</Fact>
      <Fact label="Se les debe, clases dadas">
        <Money value={sumOf(teachers, 'givenAmount')} />
      </Fact>
      <Fact label="Clases futuras">
        <span className="font-normal text-muted-foreground">
          <Money value={sumOf(teachers, 'comingAmount')} />
        </span>
      </Fact>
    </SummaryStrip>
  );
}

function Teachers() {
  const [open, setOpen] = useState<
    { type: 'create' } | { type: TeacherDialog; teacher: Teacher }
  >();
  const listRef = useRef<HTMLElement>(null);
  const list = useQuery(trpc.teachers.list.queryOptions());
  const { buscar = '', filtro = 'todos' } = Route.useSearch();
  const navigate = Route.useNavigate();
  const setSearch = (
    change: { buscar?: string; filtro?: Exclude<Filter, 'todos'> },
    replace = false,
  ) =>
    navigate({
      search: (old) => ({ ...old, ...change }),
      replace,
      resetScroll: false,
    });
  const found = list.data?.filter((teacher) =>
    matches(fullName(teacher), buscar),
  );
  const teachers = found?.filter(filters[filtro].is);
  const count = teachers?.length;
  const letters = initials(teachers ?? []);
  /** A dialog that fades out calls this after a newer one opened, so it clears only its own. */
  const close = () => {
    setOpen((now) => (now === open ? undefined : now));
    /** A write can take away the row that had the focus, and with no fade the dialog finds no other place for it. */
    setTimeout(() => {
      if (document.activeElement === document.body)
        listRef.current?.focus({ preventScroll: true });
    });
  };

  return (
    <section className="flex w-full flex-col pb-4">
      <ListHeader
        title="Profesores"
        search={
          <SearchField
            label="Buscar profesores"
            value={buscar}
            onChange={(text) => setSearch({ buscar: text || undefined }, true)}
          />
        }
        filters={
          <Filters
            label="Filtrar profesores"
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
              Agregar<span className="max-lg:sr-only"> profesor</span>
            </span>
          </Button>
        }
      />
      <section
        ref={listRef}
        tabIndex={-1}
        aria-label="Lista de profesores"
        className="outline-none"
      >
        <Totals teachers={list.data} />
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
        {teachers?.length === 0 && (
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
                  ? `No hay profesores con “${buscar}”.`
                  : 'No hay profesores en este filtro.'}
              </EmptyState>
            ) : (
              <EmptyState
                action={
                  <Button onClick={() => setOpen({ type: 'create' })}>
                    Agregar profesor
                  </Button>
                }
              >
                Todavía no hay profesores.
              </EmptyState>
            )}
          </div>
        )}
        {teachers && teachers.length > 0 && (
          <table
            role="table"
            className="block w-full border-separate border-spacing-0 lg:table lg:table-fixed"
          >
            <caption className="sr-only">
              Profesores, con lo que se les debe
            </caption>
            <thead role="rowgroup" className="hidden lg:table-header-group">
              <tr role="row">
                <td aria-hidden className={`${headCell} w-14`} />
                <th role="columnheader" className={`${headCell} text-left`}>
                  Profesor
                </th>
                <th
                  role="columnheader"
                  className={`${headCell} w-44 pr-4 text-right xl:w-52`}
                >
                  Se le debe
                </th>
                <th
                  role="columnheader"
                  className={`${headCell} w-44 pr-4 text-right xl:w-52`}
                >
                  Clases futuras
                </th>
                <th role="columnheader" className={`${headCell} w-36 xl:w-44`}>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="block lg:table-row-group">
              {teachers.map((teacher, i) => (
                <TeacherRow
                  key={teacher.id}
                  teacher={teacher}
                  letter={letters[i]!}
                  onOpen={(type) => setOpen({ type, teacher })}
                />
              ))}
            </tbody>
          </table>
        )}
      </section>
      <p role="status" className="sr-only">
        {count !== undefined &&
          `${count} ${count === 1 ? 'profesor' : 'profesores'} en la lista`}
      </p>
      {open?.type === 'create' && <TeacherSheet key="create" onClose={close} />}
      {open?.type === 'edit' && (
        <TeacherSheet
          key={`edit-${open.teacher.id}`}
          teacher={open.teacher}
          onClose={close}
        />
      )}
      {open?.type === 'delete' && (
        <DeleteTeacher
          key={`delete-${open.teacher.id}`}
          teacher={open.teacher}
          onClose={close}
        />
      )}
    </section>
  );
}

export const Route = createFileRoute('/profesores/')({
  validateSearch: z.object({
    buscar: z.string().optional().catch(undefined),
    filtro: z.enum(['por-pagar', 'inactivos']).optional().catch(undefined),
  }),
  component: Teachers,
});
