import { cn } from 'cn';
import type { ReactNode } from 'react';
import { isoDay, monthName } from '../format.ts';
import { headCell, RowButton } from './person-list.tsx';
import { Bone, EmptyState, ErrorState, Skeleton } from './states.tsx';
import { MonthPicker } from './month-picker.tsx';
import { focusHistory } from './person-page.tsx';
import { DateText } from './values.tsx';

export type HistoryRow = {
  id: string;
  date: Date;
  isComing: boolean;
  title: ReactNode;
  /** Makes the title a button whose press area is the detail cell. */
  onOpen?: () => void;
  detail: ReactNode;
  /** The values left and right of the axis. */
  left?: ReactNode;
  right?: ReactNode;
  action?: ReactNode;
};

type Side = { label: string; total: ReactNode };

const headBox =
  'flex flex-col items-start gap-2 px-4 py-3 max-lg:border-t max-lg:border-axis lg:flex-row lg:items-center lg:justify-between lg:px-6';
const leftCell =
  'pr-4 text-right whitespace-nowrap lg:border-r-2 lg:border-r-axis';
const rightCell = 'pr-4 text-right whitespace-nowrap lg:pr-6 lg:pl-4';
const cell = 'py-2 align-top lg:border-b';

/** The rows of a history while they load. */
export const HistoryBones = ({ hasHead }: { hasHead?: boolean }) => (
  <div aria-hidden>
    {hasHead && (
      <div className={headBox}>
        <Bone className="h-7 w-24" />
        <Bone className="h-11 w-60 lg:h-10" />
      </div>
    )}
    <div className="h-10 border-b-2 border-axis bg-muted max-lg:hidden" />
    {[1, 2, 3, 4, 5].map((line) => (
      <div
        key={line}
        className="flex h-15 items-center justify-between border-b px-4 lg:px-6"
      >
        <Bone className="w-1/3" />
        <Bone className="w-1/5" />
      </div>
    ))}
  </div>
);

/** The account table of one month: a table on a desktop, a list of days on a phone. `rows` is newest first, and undefined while it loads. */
export function MonthHistory({
  month,
  onMonth,
  rows,
  error,
  isFetching,
  onRetry,
  left,
  right,
}: {
  month: string;
  onMonth: (month: string) => void;
  rows?: HistoryRow[];
  error?: string;
  isFetching: boolean;
  onRetry: () => void;
  left: Side;
  right: Side;
}) {
  const name = monthName(month);
  const hasComing = !!rows?.some((row) => row.isComing);
  const groups = [
    ['Clases futuras', rows?.filter((row) => row.isComing) ?? []],
    ['Hasta hoy', rows?.filter((row) => !row.isComing) ?? []],
  ] as const;
  return (
    <>
      <div className={headBox}>
        <h2 className="text-xl leading-7 font-extrabold">Historial</h2>
        <MonthPicker value={month} onChange={onMonth} />
      </div>
      {error && (
        <div className="px-4 lg:px-6">
          <ErrorState
            isRetrying={isFetching}
            onRetry={() => {
              focusHistory();
              onRetry();
            }}
          >
            {error}
          </ErrorState>
        </div>
      )}
      {!rows && !error && (
        <Skeleton>
          <HistoryBones />
        </Skeleton>
      )}
      {rows?.length === 0 && (
        <div className="border-t px-4 lg:px-6">
          <EmptyState>No hay movimientos en {name}.</EmptyState>
        </div>
      )}
      {!!rows?.length && (
        <table
          role="table"
          className="w-full border-separate border-spacing-0 max-lg:flex max-lg:flex-col lg:table"
        >
          <caption className="sr-only">Movimientos de {name}</caption>
          <thead role="rowgroup" className="max-lg:hidden">
            <tr role="row">
              <th
                role="columnheader"
                className={`${headCell} w-28 pr-4 pl-6 text-left`}
              >
                Fecha
              </th>
              <th role="columnheader" className={`${headCell} text-left`}>
                Detalle
              </th>
              <th
                role="columnheader"
                className={`${headCell} w-32 border-r-2 border-r-axis pr-4 text-right xl:w-38`}
              >
                {left.label}
              </th>
              <th
                role="columnheader"
                className={`${headCell} w-32 pr-6 text-right xl:w-42`}
              >
                {right.label}
              </th>
            </tr>
          </thead>
          {groups.map(([group, list]) =>
            list.length ? (
              <tbody key={group} role="rowgroup" className="max-lg:block">
                {hasComing && (
                  <tr role="row" className="max-lg:block">
                    <th
                      scope="rowgroup"
                      role="rowheader"
                      colSpan={4}
                      className="border-b bg-muted px-4 py-1 text-left text-sm font-semibold max-lg:block lg:px-6"
                    >
                      {group}
                    </th>
                  </tr>
                )}
                {list.map((row, i) => {
                  const isDayStart =
                    i === 0 || isoDay(row.date) !== isoDay(list[i - 1]!.date);
                  return (
                    <tr
                      key={row.id}
                      role="row"
                      className={cn(
                        'hover:bg-accent max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:gap-x-3 max-lg:border-b',
                        row.isComing && 'text-muted-foreground',
                      )}
                    >
                      <td
                        role="cell"
                        className={cn(
                          cell,
                          'lg:pr-4 lg:pl-6',
                          isDayStart
                            ? 'max-lg:col-span-full max-lg:bg-muted max-lg:px-4 max-lg:py-1.5 max-lg:text-sm max-lg:font-bold'
                            : 'max-lg:sr-only',
                        )}
                      >
                        <DateText date={row.date} />
                      </td>
                      <td
                        role="cell"
                        className={cn(
                          cell,
                          'max-lg:pl-4',
                          row.onOpen && 'relative',
                        )}
                      >
                        <span className="wrap-anywhere">
                          {row.onOpen ? (
                            <RowButton onClick={row.onOpen}>
                              {row.title}
                            </RowButton>
                          ) : (
                            row.title
                          )}
                        </span>
                        <span className="block text-sm text-muted-foreground">
                          {row.detail}
                        </span>
                        {row.action}
                      </td>
                      {(
                        [
                          [row.left, leftCell],
                          [row.right, rightCell],
                        ] as const
                      ).map(([value, align], k) => (
                        <td
                          key={k}
                          role="cell"
                          className={cn(align, cell, !value && 'max-lg:hidden')}
                        >
                          {value}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            ) : null,
          )}
          <tfoot
            role="rowgroup"
            className="font-bold max-lg:order-first max-lg:border-y max-lg:border-axis"
          >
            <tr
              role="row"
              className="max-lg:flex max-lg:flex-wrap max-lg:justify-between max-lg:gap-x-4 max-lg:px-4 max-lg:py-2"
            >
              <td
                role="cell"
                className="max-lg:hidden lg:border-t-2 lg:border-t-axis"
              />
              <th
                scope="row"
                role="rowheader"
                className="py-2 text-left max-lg:sr-only lg:border-t-2 lg:border-t-axis"
              >
                Total del mes
              </th>
              {(
                [
                  [left, leftCell],
                  [right, rightCell],
                ] as const
              ).map(([total, width]) => (
                <td
                  key={total.label}
                  role="cell"
                  className={`${width} py-2 max-lg:p-0 lg:border-t-2 lg:border-t-axis`}
                >
                  <span className="font-normal lg:hidden">{total.label} </span>
                  {total.total}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      )}
    </>
  );
}
