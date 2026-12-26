import { cn } from 'cn';
import type { ReactNode } from 'react';
import { bodyCell, headCell } from './person-list.tsx';
import { Money } from './values.tsx';

export type Column<T> = {
  /** Unique in its table. */
  head: string;
  /** For the head and the cells. Below `lg` it also gives the place on the card. */
  className?: string;
  cell: (row: T) => ReactNode;
  /** The name of the row. By default the first column. */
  isRowHead?: boolean;
  /** Keeps the head for screen readers only. */
  isHeadHidden?: boolean;
  /** The cell of this column in the band of a group. */
  subtotal?: (rows: T[]) => ReactNode;
};

/** `title` is unique in its table. `isBandHidden` leaves the band row out. */
export type Group<T> = {
  title: string;
  note?: string;
  isBandHidden?: boolean;
  rows: T[];
};

/** The classes of a cell of a row and of a band. */
const cellClass = (className?: string) =>
  cn(
    bodyCell,
    'lg:h-11 lg:px-2 lg:py-1.5 lg:first:pl-6 lg:last:pr-6',
    className,
  );

/** A dash for an amount of nothing. Screen readers hear "nada". */
export function Nothing() {
  return (
    <>
      <span aria-hidden className="text-muted-foreground">
        –
      </span>
      <span className="sr-only">nada</span>
    </>
  );
}

/** An amount with a muted note. The note shows from `lg` on. */
export function Share({
  amount,
  note,
}: {
  amount: string | number;
  note: ReactNode;
}) {
  return (
    <span className="flex flex-col items-end min-[90rem]:flex-row-reverse min-[90rem]:items-baseline min-[90rem]:gap-4">
      <Money value={amount} />{' '}
      <span className="text-sm font-normal text-muted-foreground max-lg:hidden">
        {note}
      </span>
    </span>
  );
}

/** Strip of totals above a table. An item without a value shows a dash. Two items share one line on a phone. */
export function LedgerTotals({
  items,
  className,
}: {
  items: { label: string; value?: number; note?: string }[];
  className?: string;
}) {
  const isPair = items.length === 2;
  return (
    <dl className={cn('grid grid-cols-2 border-b lg:flex', className)}>
      {items.map(({ label, value, note }, i) => (
        <div
          key={label}
          className={cn(
            'px-4 py-3 lg:min-w-56 lg:px-6',
            i === 0 && !isPair && 'max-lg:col-span-2',
            i > 0 && (isPair ? 'border-l' : 'max-lg:border-t lg:border-l'),
            i === 1 && (isPair ? 'border-l-axis' : 'lg:border-l-axis'),
            i > 1 && 'max-lg:border-l',
          )}
        >
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="text-xl font-bold max-[22rem]:text-lg">
            <Money value={value} />
          </dd>
          {note && <dd className="text-sm text-muted-foreground">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** A table of rows with a name each, in groups. A group has a band, unless it hides it. Below `lg` each row is a card. */
export function Ledger<T extends { id: string }>({
  caption,
  columns,
  groups,
}: {
  caption: string;
  columns: Column<T>[];
  groups: Group<T>[];
}) {
  /** The title of a band spans the columns before the first subtotal. */
  const found = columns.findIndex((column) => column.subtotal);
  const bandSpan = found === -1 ? columns.length : found;
  const rowHead = Math.max(
    0,
    columns.findIndex((column) => column.isRowHead),
  );
  return (
    <table
      role="table"
      className="block w-full border-separate border-spacing-0 lg:table lg:table-fixed"
    >
      <caption className="sr-only">{caption}</caption>
      <thead role="rowgroup" className="hidden lg:table-header-group">
        <tr role="row">
          {columns.map(({ head, className, isHeadHidden }) => (
            <th
              key={head}
              role="columnheader"
              className={cn(
                headCell,
                'px-2 text-left first:pl-6 last:pr-6',
                className,
              )}
            >
              {isHeadHidden ? <span className="sr-only">{head}</span> : head}
            </th>
          ))}
        </tr>
      </thead>
      {groups
        .filter((group) => group.rows.length > 0)
        .map(({ title, note, isBandHidden, rows }, g) => {
          const rule = g > 0 && 'lg:border-t lg:border-t-axis';
          return (
            <tbody
              key={title}
              role="rowgroup"
              className="block lg:table-row-group"
            >
              {!isBandHidden && (
                <tr
                  role="row"
                  className={cn(
                    'block border-b bg-accent px-4 py-2.5 font-bold lg:table-row lg:p-0',
                    g > 0 && 'border-t border-t-axis',
                  )}
                >
                  <th
                    scope="rowgroup"
                    role="rowheader"
                    colSpan={bandSpan}
                    className={cn(
                      cellClass(),
                      'flex flex-wrap items-baseline justify-between gap-x-3 text-left lg:table-cell',
                      rule,
                    )}
                  >
                    {title}{' '}
                    <span className="text-sm font-normal text-muted-foreground lg:ml-3">
                      {note}
                    </span>
                  </th>
                  {columns
                    .slice(bandSpan)
                    .map(({ head, className, subtotal }) => (
                      <td
                        key={head}
                        role="cell"
                        className={cn(
                          cellClass(className),
                          rule,
                          'max-lg:hidden',
                        )}
                      >
                        {subtotal?.(rows)}
                      </td>
                    ))}
                </tr>
              )}
              {rows.map((row) => (
                <tr
                  key={row.id}
                  role="row"
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-b px-4 py-2.5 hover:bg-accent lg:table-row lg:p-0"
                >
                  {columns.map(({ head, className, cell }, i) =>
                    i === rowHead ? (
                      <th
                        key={head}
                        scope="row"
                        role="rowheader"
                        className={cn(
                          cellClass(className),
                          'text-left font-normal',
                        )}
                      >
                        {cell(row)}
                      </th>
                    ) : (
                      <td
                        key={head}
                        role="cell"
                        className={cellClass(className)}
                      >
                        {cell(row)}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          );
        })}
    </table>
  );
}
