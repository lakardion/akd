import { Link } from '@tanstack/react-router';
import type { inferRouterOutputs } from '@trpc/server';
import { cn } from 'cn';
import { CalendarPlus, Lock, Pencil, Trash2 } from 'lucide-react';
import { Fragment } from 'react';
import type { AppRouter } from '../server/router/index.ts';
import {
  classState,
  fullName,
  hoursText,
  isoDay,
  nearDay,
  times,
} from '../format.ts';
import { ActionsMenu } from './actions-menu.tsx';
import { classSubject } from './class-detail.tsx';
import { DateText, DebtMark, Hours, Money, PersonName } from './values.tsx';

export type ClassRow =
  inferRouterOutputs<AppRouter>['classSessions']['list']['classSessions'][number];

/** The names of the students in one run of text. Who owes hours is marked. */
export function ClassStudents({
  students,
}: {
  students: ClassRow['students'];
}) {
  if (students.length === 0) return <>Sin alumnos</>;
  return students.map((student, i) => (
    <Fragment key={student.id}>
      {i > 0 && ', '}
      {Number(student.debtHours) > 0 ? (
        <mark className="border-b-2 border-debt-edge bg-debt box-decoration-clone text-debt-foreground">
          {fullName(student)}
          <span className="sr-only">
            {' '}
            (debe {hoursText(student.debtHours)})
          </span>
        </mark>
      ) : (
        fullName(student)
      )}
    </Fragment>
  ));
}

/** From `xl` up a row is one line of eight columns. Below it a row is a card. */
const columns =
  'xl:grid-cols-[10rem_8rem_minmax(8rem,1fr)_minmax(0,1.7fr)_5rem_11.5rem_9rem_3.5rem]';

const headCell =
  'px-3 py-2.5 text-sm font-semibold first:border-r-2 first:border-axis first:pl-6';

const heads = [
  ['Día', 'text-left'],
  ['Hora', 'text-left'],
  ['Profesor', 'text-left'],
  ['Alumnos', 'text-left'],
  ['Horas', 'text-right'],
  ['Deuda', 'text-right'],
  ['Al profesor', 'text-left'],
] as const;

/** The classes of a cell that sits in its own column from `xl` up. */
const cell = 'px-4 xl:col-span-1 xl:row-start-1 xl:px-3 xl:py-3';

export type ClassAction = 'edit' | 'copy' | 'delete';

/** The "⋯" menu of a row. A paid class cannot be edited or deleted. */
function ClassMenu({
  row,
  onOpen,
}: {
  row: ClassRow;
  onOpen: (type: ClassAction, row: ClassRow) => void;
}) {
  const reason = row.locked
    ? 'Está pagada al profesor. Primero deshacé el pago.'
    : undefined;
  return (
    <ActionsMenu
      label={`Acciones de la clase de ${classSubject(row)}`}
      actions={[
        {
          label: 'Editar',
          icon: <Pencil aria-hidden />,
          onSelect: () => onOpen('edit', row),
          reason,
        },
        {
          label: 'Duplicar',
          icon: <CalendarPlus aria-hidden />,
          onSelect: () => onOpen('copy', row),
        },
        {
          label: 'Eliminar',
          icon: <Trash2 aria-hidden />,
          onSelect: () => onOpen('delete', row),
          destructive: true,
          reason,
        },
      ]}
    />
  );
}

const TeacherPayment = ({ row }: { row: ClassRow }) => {
  /** A class with no students never gets paid. */
  const payment = row.locked
    ? ', pagada'
    : row.students.length
      ? ', sin pagar'
      : '';
  return (
    <span className="flex items-center gap-1.5">
      {row.locked && <Lock aria-hidden className="size-4 shrink-0" />}
      <span>
        {classState(row.date, row.hours)}
        {payment}
        {payment && <span className="xl:hidden"> al profesor</span>}
      </span>
    </span>
  );
};

/** The classes, newest first, with the day in the margin of its first row. */
export function ClassTable({
  rows,
  onOpen,
}: {
  rows: ClassRow[];
  onOpen: (type: ClassAction, row: ClassRow) => void;
}) {
  return (
    <table role="table" className="block w-full">
      <caption className="sr-only">Clases, con sus alumnos y su deuda</caption>
      <thead
        role="rowgroup"
        className="hidden border-b-2 border-axis bg-muted xl:sticky xl:top-0 xl:z-2 xl:block"
      >
        <tr role="row" className={cn('xl:grid', columns)}>
          {heads.map(([name, align]) => (
            <th key={name} role="columnheader" className={cn(headCell, align)}>
              {name}
            </th>
          ))}
          <th role="columnheader" className={headCell}>
            <span className="sr-only">Acciones</span>
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup" className="block xl:border-b">
        {rows.map((row, i) => {
          const isDayStart =
            i === 0 || isoDay(rows[i - 1]!.date) !== isoDay(row.date);
          const near = isDayStart && nearDay(row.date);
          const owes = row.students.some((s) => Number(s.debtHours) > 0);
          const debt = row.students.reduce(
            (sum, s) => sum + Number(s.debtAmount),
            0,
          );
          const teacher = {
            name: row.teacherName,
            lastName: row.teacherLastName,
          };
          /** The line above a cell, but not under the head. */
          const line =
            i > 0 &&
            (isDayStart ? 'xl:border-t xl:border-axis' : 'xl:border-t');
          return (
            <tr
              key={row.id}
              role="row"
              className={cn(
                'relative grid grid-cols-[minmax(0,1fr)_auto_3.25rem] items-start border-b pb-3 hover:bg-accent xl:border-b-0 xl:pb-0',
                columns,
              )}
            >
              <td
                role="cell"
                className={cn(
                  'relative z-1 col-span-3 col-start-1 row-start-1 border-y border-axis bg-muted px-4 py-1.5 font-bold xl:col-span-1 xl:col-start-1 xl:self-stretch xl:border-y-0 xl:border-r-2 xl:bg-background xl:py-3 xl:pl-6',
                  isDayStart ? i > 0 && 'xl:border-t' : 'max-xl:sr-only',
                )}
              >
                <span className={isDayStart ? undefined : 'sr-only'}>
                  <DateText date={row.date} />
                </span>
                {near && (
                  <>
                    {' '}
                    <span className="text-sm font-normal text-muted-foreground xl:block">
                      {near}
                    </span>
                  </>
                )}
              </td>
              <th
                role="rowheader"
                scope="row"
                className={cn(
                  cell,
                  line,
                  'col-start-1 row-start-2 pt-3 text-left font-bold xl:col-start-2',
                )}
              >
                <Link
                  to="/clases"
                  search={(old) => ({ ...old, clase: row.id })}
                  replace
                  resetScroll={false}
                  className="underline-offset-4 after:absolute after:inset-0 hover:underline xl:scroll-mt-14"
                >
                  {times(row.date, row.hours)}
                  <span className="sr-only">
                    , clase de {fullName(teacher)}
                  </span>
                </Link>
              </th>
              <td
                role="cell"
                className={cn(
                  cell,
                  line,
                  'col-span-2 col-start-1 row-start-3 xl:col-start-3',
                )}
              >
                <PersonName person={teacher} />
              </td>
              <td
                role="cell"
                className={cn(
                  cell,
                  line,
                  'col-span-3 col-start-1 row-start-4 text-sm [overflow-wrap:anywhere] text-muted-foreground xl:col-start-4',
                )}
              >
                <ClassStudents students={row.students} />
              </td>
              <td
                role="cell"
                className={cn(
                  cell,
                  line,
                  'col-start-2 row-start-2 pt-3 text-right max-xl:text-sm max-xl:font-semibold xl:col-start-5',
                )}
              >
                <Hours value={row.hours} />
              </td>
              <td
                role="cell"
                className={cn(
                  cell,
                  line,
                  'col-span-2 col-start-2 row-start-5 pt-2 text-right xl:col-start-6',
                )}
              >
                {owes && (
                  <DebtMark>
                    <Money value={debt} />
                  </DebtMark>
                )}
              </td>
              <td
                role="cell"
                className={cn(
                  cell,
                  line,
                  'col-start-1 row-start-5 pt-2 text-sm xl:col-start-7',
                )}
              >
                <TeacherPayment row={row} />
              </td>
              <td
                role="cell"
                className={cn(
                  line,
                  'col-start-3 row-span-2 row-start-2 pt-1 pr-2 xl:col-start-8 xl:row-span-1 xl:row-start-1 xl:px-2 xl:py-0.5',
                )}
              >
                {/** Only the button is above the press area of the row. */}
                <div className="relative z-1 w-fit xl:[&_button]:scroll-mt-14">
                  <ClassMenu row={row} onOpen={onOpen} />
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
