import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Lock } from 'lucide-react';
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import {
  classState,
  classesText,
  hours,
  instant,
  isoDay,
  monthName,
  time,
  times,
  weekdayName,
} from '../format.ts';
import { addDays, axisOf, mondayOf, spanOf, stack } from '../schedule.ts';
import { errorText, trpc } from '../trpc.ts';
import { ClassStudents, type ClassRow } from './class-list.tsx';
import { ListSkeleton } from './person-list.tsx';
import { ErrorState } from './states.tsx';
import { PersonName, ClassRule } from './values.tsx';

const wide = matchMedia('(min-width: 64rem)');
const onWide = (onChange: () => void) => {
  wide.addEventListener('change', onChange);
  return () => wide.removeEventListener('change', onChange);
};
/** True from `lg` up, where the schedule has room. */
export const useIsWide = () => useSyncExternalStore(onWide, () => wide.matches);

type Axis = ReturnType<typeof axisOf>;

/** The least width of a text, so that a short class still has room for its names. */
const minTextWidth = '10.75rem';
/** The space under a class, in pixels. */
const gap = 10;

const hourLines = (axis: Axis) => ({
  backgroundImage:
    'linear-gradient(to right, var(--border) 1px, transparent 1px)',
  backgroundSize: `${100 / (axis.to - axis.from)}% 100%`,
});

/** The classes of a day. Each goes to the first height where it touches no other class, and a text that wraps moves the ones below it. */
function Entries({ rows, axis }: { rows: ClassRow[]; axis: Axis }) {
  const total = axis.to - axis.from;
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const element = list.current!;
    const items = [...element.children] as HTMLElement[];
    const place = () => {
      const boxes = items.map((item) => {
        const { left, right, height } =
          item.firstElementChild!.getBoundingClientRect();
        return { from: left + 1, to: right, height };
      });
      const placed = stack(boxes, gap);
      items.forEach((item, i) => {
        item.style.top = `${placed[i]!.top}px`;
      });
      element.style.height = `${Math.max(0, ...placed.map((p) => p.end))}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    for (const item of items) observer.observe(item);
    return () => observer.disconnect();
  });
  return (
    <ul ref={list} className="[container-type:inline-size] relative">
      {rows.map((row) => {
        const { from, to } = spanOf(row);
        const left = ((from - axis.from) / total) * 100;
        const width = ((to - from) / total) * 100;
        const teacher = {
          name: row.teacherName,
          lastName: row.teacherLastName,
        };
        return (
          <li key={row.id} className="pointer-events-none absolute inset-x-0">
            <Link
              to="/clases"
              search={(old) => ({ ...old, clase: row.id })}
              replace
              resetScroll={false}
              className="group pointer-events-auto block"
              style={{
                marginLeft: `min(${left}cqw, 100cqw - ${minTextWidth})`,
                width: `max(${width}cqw, ${minTextWidth})`,
              }}
            >
              <ClassRule
                date={row.date}
                length={row.hours}
                style={{
                  marginLeft: `max(0px, ${left}cqw - 100cqw + ${minTextWidth})`,
                  width: `${width}cqw`,
                }}
              />
              <span className="mr-2 block bg-(--band) py-1 pr-1 text-sm leading-[1.3] [overflow-wrap:anywhere] group-hover:bg-muted">
                <span aria-hidden className="font-bold">
                  {time(row.date)}
                </span>
                <span className="sr-only">{times(row.date, row.hours)}</span>{' '}
                <PersonName person={teacher} />
                {row.locked && (
                  <>
                    {' '}
                    <Lock aria-hidden className="inline size-3.5" />
                    <span className="sr-only">, pagada al profesor</span>
                  </>
                )}{' '}
                <span className="block text-muted-foreground">
                  <ClassStudents students={row.students} />
                </span>
                <span className="sr-only">
                  . {classState(row.date, row.hours)}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Band({
  day,
  rows,
  axis,
}: {
  day: string;
  rows: ClassRow[];
  axis: Axis;
}) {
  const isToday = day === isoDay();
  const hourSum = rows.reduce((sum, row) => sum + Number(row.hours), 0);
  const weekday = weekdayName(instant(day));
  const number = Number(day.slice(8));
  return (
    <section
      aria-label={`${weekday} ${number} de ${monthName(day.slice(0, 7))}, ${classesText(rows.length)}`}
      className={`grid grid-cols-[9rem_1fr] border-b ${isToday ? '[--band:var(--accent)]' : '[--band:var(--background)]'}`}
    >
      <div className="border-r-2 border-axis bg-(--band) py-3 pr-2 pl-6 text-sm text-muted-foreground">
        <h2 className="text-foreground">
          <span className="block text-[15px] font-semibold first-letter:uppercase">
            {weekday}
          </span>{' '}
          <span
            className={`mt-0.5 -ml-1 inline-block px-1 text-[28px] leading-8 font-extrabold [font-stretch:112%] ${isToday ? 'bg-secondary text-secondary-foreground' : ''}`}
          >
            {number}
          </span>
          {isToday && (
            <>
              {' '}
              <span className="ml-1 font-bold">Hoy</span>
            </>
          )}
        </h2>
        {rows.length > 0 && (
          <p className="mt-1.5">
            {classesText(rows.length)}
            <br />
            {hours(hourSum)}
          </p>
        )}
      </div>
      <div className="bg-(--band) pr-2 pl-2.5">
        <div className="min-h-full pt-3 pb-9" style={hourLines(axis)}>
          <Entries rows={rows} axis={axis} />
        </div>
      </div>
    </section>
  );
}

/** The seven days of this week, each as a band with its classes on the hours of the day. */
export function Schedule() {
  const monday = mondayOf(isoDay());
  const week = useQuery(
    trpc.classSessions.range.queryOptions({
      from: instant(monday),
      to: instant(addDays(monday, 7)),
    }),
  );
  const error = week.error && (
    <div className="px-6">
      <ErrorState
        isRetrying={week.isFetching}
        onRetry={() => void week.refetch()}
      >
        {errorText(week.error)}
      </ErrorState>
    </div>
  );
  if (!week.data)
    return (
      <>
        {error}
        {week.isPending && <ListSkeleton />}
      </>
    );
  /** The class of the Sunday before that ends after midnight is not in the week. */
  const rows = week.data.filter((row) => isoDay(row.date) >= monday);
  const axis = axisOf(rows);
  const total = axis.to - axis.from;
  return (
    <>
      {error}
      <div
        aria-hidden
        className="grid h-9 grid-cols-[9rem_1fr] border-b-2 border-axis bg-muted text-sm font-semibold"
      >
        <span className="border-r-2 border-axis pl-6 leading-9">Día</span>
        <div className="pr-2 pl-2.5">
          <div className="relative h-full">
            {Array.from({ length: total }, (_, i) => (
              <span
                key={i}
                className="absolute inset-y-0 flex items-center pl-1.5"
                style={{ left: `${(i / total) * 100}%` }}
              >
                {axis.from + i}
              </span>
            ))}
          </div>
        </div>
      </div>
      {Array.from({ length: 7 }, (_, i) => {
        const day = addDays(monday, i);
        return (
          <Band
            key={day}
            day={day}
            rows={rows.filter((row) => isoDay(row.date) === day)}
            axis={axis}
          />
        );
      })}
    </>
  );
}
