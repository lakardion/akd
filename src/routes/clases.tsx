import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { cn } from 'cn';
import { SlidersHorizontal } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
import { z } from 'zod';
import { AddClass, useIsAddBlocked } from '../components/add-class.tsx';
import {
  ClassFilters,
  type ClassFilterValue,
} from '../components/class-filters.tsx';
import { ClassDetail, DeleteClass } from '../components/class-detail.tsx';
import { ClassSheet } from '../components/class-sheet.tsx';
import { DateSteps } from '../components/date-steps.tsx';
import {
  ClassTable,
  type ClassAction,
  type ClassRow,
} from '../components/class-list.tsx';
import { PageHeader } from '../components/page-header.tsx';
import { ListSkeleton } from '../components/person-list.tsx';
import { Schedule, WeekTotals, useWeek } from '../components/schedule.tsx';
import { EmptyState, ErrorState, ErrorText } from '../components/states.tsx';
import { Button } from '../components/ui/button.tsx';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '../components/ui/segmented-control.tsx';
import { toast } from '../components/ui/toast.tsx';
import type { ClassFormSource } from '../components/use-class-form.ts';
import { classesText, instant } from '../format.ts';
import { addDays } from '../schedule.ts';
import { errorText, queryClient, trpc } from '../trpc.ts';

const side = 'px-4 lg:px-6';

function Classes() {
  const { clase, profesor, alumno, pago, vista, dia } = Route.useSearch();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const isSchedule = vista !== 'lista';
  const filters = {
    teacherId: profesor,
    studentId: alumno,
    paid: pago && pago === 'pagada',
  };
  const filterCount = [profesor, alumno, pago].filter(Boolean).length;
  const isFiltered = filterCount > 0;
  /** A phone hides the filters until their button is pressed. */
  const [areFiltersOpen, setAreFiltersOpen] = useState(false);
  const filtersId = useId();
  const week = useWeek({ day: dia, isOn: isSchedule, isFiltered, ...filters });
  const list = useInfiniteQuery(
    trpc.classSessions.list.infiniteQueryOptions(
      {
        ...filters,
        until: dia ? instant(addDays(dia, 1)) : undefined,
      },
      {
        getNextPageParam: (page) => page.nextCursor,
        placeholderData: keepPreviousData,
        enabled: !isSchedule,
      },
    ),
  );
  const classes = list.data?.pages.flatMap((page) => page.classSessions);
  const hasFilter = isFiltered || Boolean(dia);
  /** A filter adds an entry, so "Back" brings the old one back. */
  const setFilters = (change: ClassFilterValue & { dia?: string }) =>
    navigate({ search: (old) => ({ ...old, ...change }), resetScroll: false });
  /** Keeps the default scroll: the list opens at its top, and the schedule then scrolls to its band. */
  const setDay = (day?: string) =>
    navigate({ search: (old) => ({ ...old, dia: day }) });
  /** Both views show states of the clock, so the page renders again each minute. */
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const interval = setInterval(tick, 60_000);
    return () => clearInterval(interval);
  }, []);
  const headRef = useRef<HTMLDivElement>(null);
  /** The schedule sticks its hours below the head, so it needs the height of the head. */
  useLayoutEffect(() => {
    const head = headRef.current!;
    const measure = () =>
      head.parentElement!.style.setProperty(
        '--head-height',
        `${head.getBoundingClientRect().height}px`,
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(head);
    return () => observer.disconnect();
  }, []);
  const listRef = useRef<HTMLElement>(null);
  const focusList = () => listRef.current?.focus({ preventScroll: true });
  /** The element that had the focus can be gone, so the focus goes to the list unless the user moved it. */
  const keepFocus = () =>
    setTimeout(() => {
      if (document.activeElement === document.body) focusList();
    });
  const clearFilters = () => {
    focusList();
    void setFilters({
      profesor: undefined,
      alumno: undefined,
      pago: undefined,
      ...(!isSchedule && { dia: undefined }),
    });
  };
  const loadMore = async () => {
    const { hasNextPage } = await list.fetchNextPage();
    if (!hasNextPage) keepFocus();
  };
  const [open, setOpen] = useState<
    ClassFormSource | { type: 'delete'; row: ClassRow }
  >();
  const isAddBlocked = useIsAddBlocked();
  /** A dialog that fades out calls this after a newer one opened, so it clears only its own. */
  const close = () => {
    setOpen((now) => (now === open ? undefined : now));
    keepFocus();
  };
  const press = useRef(0);
  /** The latest press wins, so a slow read never opens a form that was not asked for last. */
  const openAction = async (type: ClassAction, row: ClassRow) => {
    const mine = ++press.current;
    if (type === 'delete') {
      setOpen({ type, row });
      return;
    }
    try {
      /** A row of the list has no teacher price, which the form needs. */
      const from = await queryClient.query(
        trpc.classSessions.detail.queryOptions({ id: row.id }, { gcTime: 0 }),
      );
      /** The detail of a row is open over the list now. */
      if (mine !== press.current || router.latestLocation.search.clase) return;
      setOpen({ type, from });
    } catch (error) {
      if (mine === press.current)
        toast.error(errorText(error) ?? '', { duration: Infinity });
    }
  };

  return (
    <section className="flex w-full flex-col pb-4">
      <div
        ref={headRef}
        className={cn(
          side,
          'py-4',
          isSchedule && 'lg:sticky lg:top-0 lg:z-3 lg:bg-background',
        )}
      >
        <PageHeader title="Clases">
          {/** One box in both views, so that the switch keeps the focus. */}
          <div className="contents lg:flex lg:grow lg:flex-wrap lg:items-center lg:gap-x-4 lg:gap-y-3">
            <div className="flex w-full flex-wrap gap-2 max-lg:order-1 lg:contents">
              <SegmentedControl
                aria-label="Vista"
                className="max-lg:grow"
                value={isSchedule ? 'horario' : 'lista'}
                onValueChange={(next) =>
                  next &&
                  void navigate({
                    search: (old) => ({
                      ...old,
                      vista: next === 'lista' ? 'lista' : undefined,
                    }),
                  })
                }
              >
                <SegmentedControlItem value="horario">
                  Horario
                </SegmentedControlItem>
                <SegmentedControlItem value="lista">Lista</SegmentedControlItem>
              </SegmentedControl>
              <Button
                variant="outline"
                className="min-w-11 px-3 lg:hidden"
                aria-label={
                  filterCount ? `Filtros, ${filterCount} en uso` : 'Filtros'
                }
                aria-expanded={areFiltersOpen}
                aria-controls={filtersId}
                onClick={() => setAreFiltersOpen(!areFiltersOpen)}
              >
                <SlidersHorizontal aria-hidden />
                {filterCount > 0 && filterCount}
              </Button>
              <DateSteps
                day={dia}
                isWeek={isSchedule}
                onChange={(day) => void setDay(day)}
                onAll={() => {
                  /** "Ver todas" goes away with its press, so the focus moves first. */
                  focusList();
                  void setDay(undefined);
                }}
              />
            </div>
            <div className="contents lg:ml-auto lg:flex lg:flex-wrap lg:items-center lg:gap-4">
              <AddClass />
            </div>
          </div>
        </PageHeader>
        <div
          id={filtersId}
          className={cn(
            'mt-4 flex flex-col gap-4',
            !areFiltersOpen && 'max-lg:hidden',
          )}
        >
          <div className="flex flex-col gap-x-6 gap-y-3 xl:flex-row xl:items-end xl:justify-between">
            <div className="min-w-0 grow xl:basis-md">
              <ClassFilters
                value={{ profesor, alumno, pago }}
                onChange={(change) => void setFilters(change)}
              />
            </div>
            {isSchedule && (
              <div className="max-lg:hidden">
                <WeekTotals week={week} studentId={alumno} />
              </div>
            )}
          </div>
        </div>
      </div>
      <section
        ref={listRef}
        tabIndex={-1}
        aria-label={isSchedule ? 'Horario' : 'Lista de clases'}
        className={cn(
          'outline-none',
          (isSchedule ? week.isOld : list.isPlaceholderData) && 'opacity-60',
        )}
      >
        <p role="status" className="sr-only">
          {isSchedule
            ? week.rows &&
              !week.isOld &&
              `${classesText(week.rows.length)} en la semana`
            : classes &&
              !list.isPlaceholderData &&
              `${classesText(classes.length)} en la lista`}
        </p>
        {isSchedule ? (
          <Schedule
            day={dia}
            week={week}
            focusSection={focusList}
            /** Keeps the scroll, so that the strip of a phone stays under the finger. */
            onDay={(day) => void setFilters({ dia: day })}
            onClear={clearFilters}
            onAdd={
              isAddBlocked
                ? undefined
                : (day, time) => {
                    press.current++;
                    setOpen({ type: 'new', day, time });
                  }
            }
          />
        ) : (
          <>
            {list.error && !list.isFetchNextPageError && (
              <div className={side}>
                <ErrorState
                  onRetry={() => {
                    focusList();
                    void list.refetch();
                  }}
                  isRetrying={list.isFetching}
                >
                  {errorText(list.error)}
                </ErrorState>
              </div>
            )}
            {list.isPending && <ListSkeleton />}
            {classes?.length === 0 && (
              <div className={side}>
                {/** The button stays until its click ends, because the press itself can drop the student filter. */}
                {hasFilter || list.isPlaceholderData ? (
                  <EmptyState
                    action={
                      <Button variant="outline" onClick={clearFilters}>
                        Limpiar filtros
                      </Button>
                    }
                  >
                    Ninguna clase coincide con los filtros.
                  </EmptyState>
                ) : (
                  <EmptyState action={<AddClass />}>
                    Todavía no hay clases.
                  </EmptyState>
                )}
              </div>
            )}
            {classes && classes.length > 0 && (
              <ClassTable
                rows={classes}
                onOpen={(type, row) => void openAction(type, row)}
              />
            )}
            {list.hasNextPage && (
              <div className="flex flex-wrap items-center justify-center gap-4 px-4 pt-4">
                <Button
                  variant="outline"
                  disabled={list.isFetching}
                  focusableWhenDisabled
                  onClick={() => void loadMore()}
                >
                  {list.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
                </Button>
                {list.isFetchNextPageError && !list.isFetching && (
                  <ErrorText>{errorText(list.error)}</ErrorText>
                )}
              </div>
            )}
            {!list.hasNextPage &&
              !list.isPlaceholderData &&
              classes &&
              classes.length > 0 && (
                <p className="px-4 pt-4 text-center text-muted-foreground">
                  No hay más clases.
                </p>
              )}
          </>
        )}
      </section>
      {open?.type === 'delete' ? (
        <DeleteClass
          key={`delete-${open.row.id}`}
          row={open.row}
          onClose={close}
        />
      ) : (
        open && (
          <ClassSheet
            key={
              open.type === 'new'
                ? `new-${open.day}-${open.time}`
                : `${open.type}-${open.from.id}`
            }
            source={open}
            onClose={close}
          />
        )
      )}
      {clase && (
        <ClassDetail
          key={clase}
          id={clase}
          onClose={() => {
            /** A press elsewhere during the fade must not lead back here. */
            const { pathname, search } = router.latestLocation;
            if (pathname === '/clases' && search.clase === clase) {
              void navigate({
                search: (old) => ({ ...old, clase: undefined }),
                replace: true,
                resetScroll: false,
              });
              keepFocus();
            }
          }}
        />
      )}
    </section>
  );
}

export const Route = createFileRoute('/clases')({
  validateSearch: z.object({
    clase: z.uuid().optional().catch(undefined),
    profesor: z.uuid().optional().catch(undefined),
    alumno: z.uuid().optional().catch(undefined),
    pago: z.enum(['pagada', 'impaga']).optional().catch(undefined),
    vista: z.enum(['horario', 'lista']).optional().catch(undefined),
    /** The years of DayField. */
    dia: z.iso.date().regex(/^20/).optional().catch(undefined),
  }),
  component: Classes,
});
