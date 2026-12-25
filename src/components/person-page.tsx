import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowDown, ArrowLeft } from 'lucide-react';
import { Fragment, useId, type ReactNode } from 'react';
import { fullName, times } from '../format.ts';
import { errorText, trpc } from '../trpc.ts';
import { PageHeader } from './page-header.tsx';
import { RowButton } from './person-list.tsx';
import { Bone, ErrorState, Skeleton } from './states.tsx';
import { DateText, PersonName } from './values.tsx';

/** Moves the focus to the history, so a retry that removes its button does not lose it. */
export const focusHistory = () =>
  document.getElementById('historial')?.focus({ preventScroll: true });

/** The page of one person: the pane with the facts and the actions, and the history beside it, or below it on a phone. `--actions-height` is the height of the sticky actions, so a focused control scrolls clear of them. A `data-reason` text in the actions makes the bar higher and takes a line of its own, below the buttons. There can be two. */
export function PersonPage({
  to,
  title,
  person,
  about,
  menu,
  account,
  actions,
  details,
  history,
}: {
  to: '/alumnos' | '/profesores';
  title: string;
  person?: { name: string; lastName: string };
  about?: ReactNode;
  menu?: ReactNode;
  account?: ReactNode;
  actions?: ReactNode;
  details?: ReactNode;
  history?: ReactNode;
}) {
  return (
    <div className="w-full grow [--actions-height:4.5rem] has-data-reason:[--actions-height:10rem] lg:grid lg:grid-cols-[minmax(19rem,32%)_minmax(0,1fr)]">
      <div
        data-slot="person-pane"
        className="contents lg:block lg:border-r lg:bg-accent"
      >
        <div className="contents lg:sticky lg:top-0 lg:block lg:max-h-dvh lg:overflow-y-auto">
          <div className="flex flex-col gap-3 bg-accent px-4 pt-2 pb-5 lg:px-6">
            <div className="flex items-center justify-between gap-2">
              <Link
                to={to}
                activeOptions={{ exact: true }}
                className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline-offset-4 hover:underline lg:min-h-10"
              >
                <ArrowLeft aria-hidden className="size-4" />
                {to === '/alumnos' ? 'Alumnos' : 'Profesores'}
              </Link>
              {menu}
            </div>
            <PageHeader title={title} person={person} />
            {about && (
              <div className="text-sm wrap-anywhere text-muted-foreground">
                {about}
              </div>
            )}
          </div>
          {account && (
            <div className="border-t border-axis bg-muted px-4 py-4 lg:px-6">
              {account}
            </div>
          )}
          {actions && (
            <div className="sticky top-0 z-2 flex flex-wrap gap-2 border-t bg-accent px-4 py-3 lg:static lg:px-6 [&>:is(a,button)]:grow [&>:is(a,button)]:px-2 [&>[data-reason]]:order-last [&>[data-reason]]:basis-full">
              {actions}
            </div>
          )}
          {details && (
            <div className="bg-accent px-4 lg:px-6 max-lg:[&_:is(a,button,summary)]:scroll-mt-(--actions-height)">
              {details}
            </div>
          )}
        </div>
      </div>
      {history && (
        /** On a phone the section fills the screen: with fewer rows the page would get shorter, and the month buttons would move away under the finger. */
        <section
          id="historial"
          tabIndex={-1}
          aria-label="Historial"
          className="min-w-0 scroll-mt-(--actions-height) outline-none max-lg:min-h-dvh max-lg:[&_button]:scroll-mt-(--actions-height)"
        >
          {history}
        </section>
      )}
    </div>
  );
}

/** The next classes of a student or a teacher, with a link on a phone down to the history. */
export function NextClasses({
  person,
  onOpen,
}: {
  person: { studentId: string } | { teacherId: string };
  onOpen: (id: string) => void;
}) {
  const headingId = useId();
  const { data, error, isFetching, isPending, refetch } = useQuery(
    trpc.classSessions.next.queryOptions(person),
  );
  return (
    <section
      aria-labelledby={headingId}
      className="-mx-4 border-t px-4 pb-4 lg:-mx-6 lg:px-6"
    >
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 id={headingId} className="font-bold">
          Próximas clases
        </h2>
        <a
          href="#historial"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4 lg:hidden"
          onClick={(event) => {
            event.preventDefault();
            document.getElementById('historial')?.scrollIntoView();
            focusHistory();
          }}
        >
          Ir al historial
          <ArrowDown aria-hidden className="size-4" />
        </a>
      </div>
      {error && (
        <ErrorState isRetrying={isFetching} onRetry={() => void refetch()}>
          {errorText(error)}
        </ErrorState>
      )}
      {isPending && !error && (
        <Skeleton className="flex flex-col gap-3">
          <Bone className="w-2/3" />
          <Bone className="w-1/2" />
        </Skeleton>
      )}
      {data?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No hay clases programadas.
        </p>
      )}
      <ol className="divide-y">
        {data?.map((row) => (
          <li key={row.id} className="relative py-2">
            <p className="flex flex-wrap justify-between gap-x-4">
              <RowButton onClick={() => onOpen(row.id)}>
                <b className="font-bold">
                  <DateText date={row.date} />
                </b>
              </RowButton>
              <span className="text-muted-foreground">
                {times(row.date, row.hours)}
              </span>
            </p>
            <p className="wrap-anywhere">
              {'teacherId' in person ? (
                row.students.length ? (
                  row.students.map((student, index) => (
                    <Fragment key={student.id}>
                      {index > 0 && ', '}
                      <PersonName person={student} />
                    </Fragment>
                  ))
                ) : (
                  <span className="text-muted-foreground">Sin alumnos</span>
                )
              ) : (
                fullName({
                  name: row.teacherName,
                  lastName: row.teacherLastName,
                })
              )}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
