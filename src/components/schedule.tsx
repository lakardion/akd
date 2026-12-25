import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { cn } from 'cn';
import { Lock, Plus } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  classState,
  classesText,
  dayText,
  hourText,
  hours,
  instant,
  isoDay,
  time,
  times,
  weekdayName,
} from '../format.ts';
import {
  addDays,
  axisOf,
  mondayOf,
  spanOf,
  stack,
  weekText,
  weekTotals,
} from '../schedule.ts';
import { errorText, trpc } from '../trpc.ts';
import { ClassStudents, type ClassRow } from './class-list.tsx';
import { Fact } from './person-list.tsx';
import { Bone, EmptyState, ErrorState, Skeleton } from './states.tsx';
import { Button } from './ui/button.tsx';
import { ClassRule, DebtMark, Hours, Money, PersonName } from './values.tsx';

/** Reads a media query. Its subscribe function is stable. */
const mediaQuery = (query: string) => {
  const media = matchMedia(query);
  const subscribe = (onChange: () => void) => {
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  };
  return () => useSyncExternalStore(subscribe, () => media.matches);
};
/** True from `lg` up, where the schedule shows the week. */
const useIsWide = mediaQuery('(min-width: 64rem)');
const useIsWider = mediaQuery('(min-width: 80rem)');

type Axis = ReturnType<typeof axisOf>;

/** The least width of a text, so that a short class still has room for its names. */
const minTextWidth = '10.75rem';
/** The space under a class, in pixels. */
const gap = 10;
/** The hours between two lines, two numbers and two buttons of a phone. */
const phoneStep = 2;

/** Keeps a target clear of the sticky page head and hour row. */
const belowHeads = 'scroll-mt-[calc(var(--head-height)+2.25rem)]';

/** The hour of Argentina now, as a number from 0 to 24. */
const hourNow = () => spanOf({ date: new Date(), hours: '0' }).from;

const hourLines = (axis: Axis, every = 1) => ({
  backgroundImage:
    'linear-gradient(to right, var(--border) 1px, transparent 1px)',
  backgroundSize: `${(100 * every) / (axis.to - axis.from)}% 100%`,
});

/** The hour numbers of the head, one for each `every` hours. */
function HourMarks({ axis, every = 1 }: { axis: Axis; every?: number }) {
  const total = axis.to - axis.from;
  return (
    <div className="relative h-full">
      {Array.from({ length: total }, (_, i) =>
        i % every ? null : (
          <span
            key={i}
            className="absolute inset-y-0 flex items-center pl-1.5"
            style={{ left: `${(i / total) * 100}%` }}
          >
            {axis.from + i}
          </span>
        ),
      )}
    </div>
  );
}

/** The change in days and slots of each arrow key. */
const moves: Record<string, [days: number, steps: number]> = {
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
};

/** The empty slots of a day, as buttons that add a class. One of the week is in the tab order, and the arrow keys move between them. */
function Slots({
  date,
  axis,
  step,
  tabHour,
  onFocus,
  onAdd,
}: {
  date: string;
  axis: Axis;
  /** The hours that a slot covers. */
  step: number;
  /** The hour of the slot in the tab order, when it is on this day. */
  tabHour?: number;
  onFocus: (hour: number) => void;
  onAdd: (day: string, time: string) => void;
}) {
  const half = (axis.from + axis.to) / 2;
  const onKeyDown = (event: KeyboardEvent) => {
    const move = moves[event.key];
    if (
      !move ||
      tabHour === undefined ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    document
      .querySelector<HTMLElement>(
        `[data-at="${addDays(date, move[0])} ${hourText(tabHour + move[1] * step)}"]`,
      )
      ?.focus({ preventScroll: true });
  };
  return (
    <div className="absolute inset-0 flex" onKeyDown={onKeyDown}>
      {Array.from({ length: (axis.to - axis.from) / step }, (_, i) => {
        const hour = axis.from + i * step;
        return (
          <button
            key={hour}
            type="button"
            data-at={`${date} ${hourText(hour)}`}
            aria-label={`Agregar clase el ${dayText(date)} a las ${hourText(hour)}`}
            tabIndex={hour === tabHour ? 0 : -1}
            className={`group relative min-w-0 flex-1 hover:bg-muted focus-visible:bg-muted focus-visible:-outline-offset-2 ${belowHeads}`}
            onFocus={(event) => {
              onFocus(hour);
              /** A band can be higher than the window and its label is at its bottom, so the slot scrolls first and then the label. */
              if (!event.currentTarget.matches(':focus-visible')) return;
              event.currentTarget.scrollIntoView({ block: 'nearest' });
              event.currentTarget.firstElementChild!.scrollIntoView({
                block: 'nearest',
              });
            }}
            onClick={() => onAdd(date, hourText(hour))}
          >
            <span
              className={`pointer-events-none invisible absolute bottom-1.5 z-1 bg-muted whitespace-nowrap group-hover:visible group-focus-visible:visible ${hour < half ? 'left-0' : 'right-0'} ${belowHeads}`}
            >
              <Plus aria-hidden className="inline size-3.5" />
              {hourText(hour)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The classes of a day. Each goes to the first height where it touches no other class, and a text that wraps moves the ones below it. */
function Entries({
  rows,
  axis,
  isPhone,
}: {
  rows: ClassRow[];
  axis: Axis;
  /** The classes of one day on a phone: each has the full width, and its text shows the hours. */
  isPhone?: boolean;
}) {
  const least = isPhone ? '100cqw' : minTextWidth;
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
    <ul
      ref={list}
      className="[container-type:inline-size] pointer-events-none relative z-1"
    >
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
              className={`group pointer-events-auto block ${belowHeads}`}
              style={{
                marginLeft: `min(${left}cqw, 100cqw - ${least})`,
                width: `max(${width}cqw, ${least})`,
              }}
            >
              <ClassRule
                date={row.date}
                length={row.hours}
                style={{
                  marginLeft: `max(0px, ${left}cqw - 100cqw + ${least})`,
                  width: `${width}cqw`,
                }}
              />
              <span className="mr-2 block bg-(--band) py-1 pr-1 text-sm leading-[1.3] [overflow-wrap:anywhere] group-hover:bg-muted">
                {isPhone ? (
                  <span className="font-bold">
                    {times(row.date, row.hours)}
                  </span>
                ) : (
                  <>
                    <span aria-hidden className="font-bold">
                      {time(row.date)}
                    </span>
                    <span className="sr-only">
                      {times(row.date, row.hours)}
                    </span>
                  </>
                )}{' '}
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

/** The hours of a day with its lines, the line of now and its classes. `children` are the slots. */
function Track({
  date,
  rows,
  axis,
  isPhone,
  children,
}: {
  date: string;
  rows: ClassRow[];
  axis: Axis;
  isPhone?: boolean;
  children?: ReactNode;
}) {
  const now = hourNow();
  return (
    <div
      className={cn('relative', isPhone ? 'py-3' : 'min-h-full pt-3 pb-9')}
      style={hourLines(axis, isPhone ? phoneStep : 1)}
    >
      {date === isoDay() && now > axis.from && now < axis.to && (
        <span
          aria-hidden
          data-slot="now"
          className="absolute inset-y-0 w-0.5 bg-primary-edge"
          style={{
            left: `${((now - axis.from) / (axis.to - axis.from)) * 100}%`,
          }}
        />
      )}
      <Entries rows={rows} axis={axis} isPhone={isPhone} />
      {children}
    </div>
  );
}

function Band({
  date,
  rows,
  axis,
  bandRef,
  slots,
}: {
  date: string;
  rows: ClassRow[];
  axis: Axis;
  bandRef?: RefObject<HTMLElement | null>;
  slots?: ReactNode;
}) {
  const isToday = date === isoDay();
  const hourSum = rows.reduce((sum, row) => sum + Number(row.hours), 0);
  const weekday = weekdayName(instant(date));
  const number = Number(date.slice(8));
  return (
    <section
      ref={bandRef}
      aria-label={`${dayText(date)}, ${classesText(rows.length)}`}
      className={`grid grid-cols-[9rem_1fr] border-b ${belowHeads} ${isToday ? '[--band:var(--accent)]' : '[--band:var(--background)]'}`}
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
        <Track date={date} rows={rows} axis={axis}>
          {slots}
        </Track>
      </div>
    </section>
  );
}

/** The rows of the schedule while the week loads. */
const ScheduleSkeleton = () => (
  <Skeleton>
    <div className="h-9 border-b-2 border-axis bg-muted" />
    {[2, 3, 2, 4, 2, 1, 1].map((count, i) => (
      <div key={i} className="grid grid-cols-[9rem_1fr] border-b">
        <div className="border-r-2 border-axis py-3 pl-6">
          <Bone className="h-4 w-16" />
          <Bone className="mt-2 h-7 w-9" />
        </div>
        <div className="flex h-36 gap-10 overflow-hidden p-3">
          {Array.from({ length: count }, (_, j) => (
            <div key={j} style={{ marginLeft: j ? 0 : i * 30 }}>
              <Bone className="h-2 w-40" />
              <Bone className="mt-2 h-4 w-32" />
              <Bone className="mt-1.5 h-4 w-36" />
            </div>
          ))}
        </div>
      </div>
    ))}
  </Skeleton>
);

/** The classes of the week of `day`, or of this week. While another week or filter loads, `rows` are the old ones, and `monday` and `isFiltered` are what these rows belong to. */
export function useWeek({
  day,
  isOn,
  isFiltered,
  ...filters
}: {
  day?: string;
  isOn: boolean;
  isFiltered: boolean;
  teacherId?: string;
  studentId?: string;
  paid?: boolean;
}) {
  const monday = mondayOf(day ?? isoDay());
  const query = useQuery(
    trpc.classSessions.range.queryOptions(
      { from: instant(monday), to: instant(addDays(monday, 7)), ...filters },
      { placeholderData: keepPreviousData, enabled: isOn },
    ),
  );
  const isOld = query.isPlaceholderData;
  const [shownFor, setShownFor] = useState({ monday, isFiltered });
  /** After a failed load the retry shows the old rows again, so they keep their own week. */
  if (
    query.data &&
    !isOld &&
    (shownFor.monday !== monday || shownFor.isFiltered !== isFiltered)
  )
    setShownFor({ monday, isFiltered });
  /** The class of the Sunday before that ends after midnight is not in the week. */
  const rows = query.data?.filter((row) => isoDay(row.date) >= shownFor.monday);
  return { ...shownFor, query, rows, isOld };
}

type Week = ReturnType<typeof useWeek>;

/** The totals of the week. They are a dash until they belong to the week and the filters on the screen. */
export function WeekTotals({
  week,
  studentId,
}: {
  week: Week;
  studentId?: string;
}) {
  const totals =
    week.rows && !week.isOld ? weekTotals(week.rows, studentId) : undefined;
  return (
    <dl className="flex gap-x-4">
      <Fact label="Clases">{totals?.classes ?? '—'}</Fact>
      <Fact label="Horas">
        <Hours value={totals?.hours} />
      </Fact>
      <Fact label="Deuda de la semana">
        {totals?.hasDebt ? (
          <DebtMark hideWord>
            <Money value={totals.debt} />
          </DebtMark>
        ) : (
          <Money value={totals?.debt} />
        )}
      </Fact>
    </dl>
  );
}

/** One day of the week on a phone: a strip of the seven days, the hours, the classes of the chosen day and a button for each second hour. */
function PhoneDay({
  day,
  week,
  onDay,
  onClear,
  onAdd,
}: {
  day: string;
  week: Week;
  onDay: (day?: string) => void;
  onClear: () => void;
  onAdd?: (day: string, time: string) => void;
}) {
  const monday = mondayOf(day);
  /** The strip moves to a new week at once, so the rows of another week do not count. */
  const rows = week.monday === monday ? week.rows : undefined;
  const dayRows = rows?.filter((row) => isoDay(row.date) === day);
  const axis = axisOf(dayRows ?? []);
  const dayTop = useRef<HTMLDivElement>(null);
  const label = useId();
  return (
    <div className="[--band:var(--background)] [--head-height:4rem]">
      <div
        role="group"
        aria-label="Día"
        className="sticky top-0 z-3 grid h-16 grid-cols-7 border-y bg-background"
      >
        {Array.from({ length: 7 }, (_, i) => {
          const date = addDays(monday, i);
          const count = rows?.filter((row) => isoDay(row.date) === date).length;
          const isToday = date === isoDay();
          return (
            <button
              /** The place and not the date, so that a new week keeps the focus. */
              key={i}
              type="button"
              aria-pressed={date === day}
              className="group relative flex flex-col items-center justify-center border-r text-[13px] leading-4 last:border-r-0 focus-visible:-outline-offset-2 aria-pressed:bg-secondary aria-pressed:text-secondary-foreground"
              onClick={() => {
                /** A new day starts under the heads when the page was scrolled down. */
                dayTop.current?.scrollIntoView({ block: 'nearest' });
                onDay(isToday ? undefined : date);
              }}
            >
              <span aria-hidden className={isToday ? 'font-bold' : undefined}>
                {isToday ? 'hoy' : weekdayName(instant(date)).slice(0, 3)}
              </span>
              <span aria-hidden className="text-lg leading-6 font-extrabold">
                {Number(date.slice(8))}
              </span>
              <span
                aria-hidden
                className="text-muted-foreground group-aria-pressed:text-inherit"
              >
                {count === undefined ? '·' : count ? `${count} cl.` : '—'}
              </span>
              <span className="sr-only">
                {dayText(date)}
                {isToday && ', hoy'}
                {count !== undefined && `, ${classesText(count)}`}
              </span>
            </button>
          );
        })}
      </div>
      {rows && dayRows ? (
        <>
          <div
            aria-hidden
            className="sticky top-(--head-height) z-2 h-9 border-b-2 border-axis bg-muted px-3 text-sm font-semibold"
          >
            <HourMarks axis={axis} every={phoneStep} />
          </div>
          <div ref={dayTop} className={belowHeads} />
          <section
            aria-label={`${dayText(day)}, ${classesText(dayRows.length)}`}
            className="px-3"
          >
            {dayRows.length > 0 ? (
              <Track date={day} rows={dayRows} axis={axis} isPhone />
            ) : (
              <EmptyState
                action={
                  week.isFiltered && (
                    <Button
                      variant="outline"
                      className={belowHeads}
                      onClick={onClear}
                    >
                      Limpiar filtros
                    </Button>
                  )
                }
              >
                {week.isFiltered
                  ? 'Ninguna clase de este día coincide con los filtros.'
                  : 'No hay clases este día.'}
              </EmptyState>
            )}
          </section>
          {onAdd && (
            <div className="border-y bg-muted px-3 pt-2 pb-3">
              <p id={label} className="mb-1.5 text-sm font-semibold">
                Agregar clase a las
              </p>
              <div
                role="group"
                aria-labelledby={label}
                className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1"
              >
                {Array.from(
                  { length: Math.ceil((axis.to - axis.from) / phoneStep) },
                  (_, i) => {
                    const hour = axis.from + i * phoneStep;
                    return (
                      <button
                        key={hour}
                        type="button"
                        className={`relative h-11 border border-input bg-background font-semibold hover:bg-accent ${belowHeads}`}
                        onClick={() => onAdd(day, hourText(hour))}
                      >
                        <span aria-hidden>{hour}</span>
                        <span className="sr-only">
                          Agregar clase el {dayText(day)} a las {hourText(hour)}
                        </span>
                      </button>
                    );
                  },
                )}
              </div>
            </div>
          )}
        </>
      ) : (
        !week.query.error && (
          <Skeleton>
            <div className="h-9 border-b-2 border-axis bg-muted" />
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="px-3 pt-4">
                <Bone className="h-2 w-40" />
                <Bone className="mt-2 h-4 w-32" />
              </div>
            ))}
          </Skeleton>
        )
      )}
    </div>
  );
}

/** The seven days of the week, each as a band with its classes on the hours of the day, or on a phone one day with a strip of the week. `focusSection` gets the focus back to the region when the load is tried again. */
export function Schedule({
  day,
  week,
  focusSection,
  onDay,
  onClear,
  onAdd,
}: {
  day?: string;
  week: Week;
  focusSection: () => void;
  /** The day of the strip on a phone. `undefined` is today. */
  onDay: (day?: string) => void;
  onClear: () => void;
  /** Gives each slot and each hour button of a phone a call to this. */
  onAdd?: (day: string, time: string) => void;
}) {
  const shown = day ?? isoDay();
  const { monday, rows, query } = week;
  const isEmpty = rows?.length === 0;
  const target = useRef<HTMLElement>(null);
  const hasBands = query.data !== undefined;
  /** The slot that had the focus last. */
  const [at, setAt] = useState<{ date: string; hour: number }>();
  const isWide = useIsWide();
  const isWider = useIsWider();
  /** The router scrolls when the page has rendered, so this comes a frame later and wins. The page measures its head in the first frame, so the scroll waits for the second. */
  useEffect(() => {
    if (!hasBands) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() =>
        target.current?.scrollIntoView({ block: 'start' }),
      );
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [hasBands, monday, day, isWide]);
  /** A week that turns empty can be scrolled under the sticky head. */
  useEffect(() => {
    if (isEmpty) target.current?.scrollIntoView({ block: 'nearest' });
  }, [isEmpty, week.isFiltered]);
  const error = query.error && (
    <div className="px-4 lg:px-6">
      <ErrorState
        isRetrying={query.isFetching}
        onRetry={() => {
          focusSection();
          void query.refetch();
        }}
      >
        {errorText(query.error)}
      </ErrorState>
    </div>
  );
  if (!isWide)
    return (
      <>
        {error}
        <PhoneDay
          day={shown}
          week={week}
          onDay={onDay}
          onClear={onClear}
          onAdd={onAdd}
        />
      </>
    );
  if (!rows)
    return (
      <>
        {error}
        {query.isPending && <ScheduleSkeleton />}
      </>
    );
  const axis = axisOf(rows);
  const total = axis.to - axis.from;
  /** A slot is a half hour from 1280 px up when the axis has at most 18 hours, and an hour else, so that it is at least 24 px wide. */
  const step = isWider && total <= 18 ? 0.5 : 1;
  const tab =
    at &&
    mondayOf(at.date) === monday &&
    at.hour >= axis.from &&
    at.hour < axis.to
      ? { date: at.date, hour: Math.floor(at.hour / step) * step }
      : {
          date: mondayOf(shown) === monday ? shown : monday,
          hour: axis.from,
        };
  return (
    <>
      {error}
      {isEmpty && (
        <section ref={target} className={cn('px-6', belowHeads)}>
          <EmptyState
            action={
              week.isFiltered && (
                <Button
                  variant="outline"
                  className={belowHeads}
                  onClick={onClear}
                >
                  Limpiar filtros
                </Button>
              )
            }
          >
            {week.isFiltered
              ? 'Ninguna clase de la semana coincide con los filtros.'
              : `No hay clases del ${weekText(monday)}.${onAdd ? ' Elegí un hueco para agregar una.' : ''}`}
          </EmptyState>
        </section>
      )}
      <div
        aria-hidden
        className="sticky top-(--head-height) z-2 grid h-9 grid-cols-[9rem_1fr] border-b-2 border-axis bg-muted text-sm font-semibold"
      >
        <span className="border-r-2 border-axis pl-6 leading-9">Día</span>
        <div className="pr-2 pl-2.5">
          <HourMarks axis={axis} />
        </div>
      </div>
      {Array.from({ length: 7 }, (_, i) => {
        const date = addDays(monday, i);
        return (
          <Band
            key={date}
            date={date}
            rows={rows.filter((row) => isoDay(row.date) === date)}
            axis={axis}
            bandRef={date === shown && !isEmpty ? target : undefined}
            slots={
              onAdd && (
                <Slots
                  date={date}
                  axis={axis}
                  step={step}
                  tabHour={tab.date === date ? tab.hour : undefined}
                  onFocus={(hour) => setAt({ date, hour })}
                  onAdd={onAdd}
                />
              )
            }
          />
        );
      })}
    </>
  );
}
