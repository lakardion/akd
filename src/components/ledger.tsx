import { cn } from 'cn';
import type { ReactNode } from 'react';
import { bodyCell, headCell } from './person-list.tsx';

export type Column<T> = {
  /** Unique in its table. */
  head: string;
  /** For the head and the cells. Below `lg` it also gives the place on the card. */
  className?: string;
  cell: (row: T) => ReactNode;
};

/** A table of rows with a name in the first column. Below `lg` each row is a card. */
export function Ledger<T extends { id: string }>({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: Column<T>[];
  rows: T[];
}) {
  return (
    <table
      role="table"
      className="block w-full border-separate border-spacing-0 lg:table lg:table-fixed"
    >
      <caption className="sr-only">{caption}</caption>
      <thead role="rowgroup" className="hidden lg:table-header-group">
        <tr role="row">
          {columns.map(({ head, className }) => (
            <th
              key={head}
              role="columnheader"
              className={cn(
                headCell,
                'px-2 text-left first:pl-6 last:pr-6',
                className,
              )}
            >
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block lg:table-row-group">
        {rows.map((row) => (
          <tr
            key={row.id}
            role="row"
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-b px-4 py-2.5 hover:bg-accent lg:table-row lg:p-0"
          >
            {columns.map(({ head, className, cell }, i) => {
              const cellClass = cn(
                bodyCell,
                'lg:h-11 lg:px-2 lg:py-1.5 lg:first:pl-6 lg:last:pr-6',
                className,
              );
              return i === 0 ? (
                <th
                  key={head}
                  scope="row"
                  role="rowheader"
                  className={cn(cellClass, 'text-left font-normal')}
                >
                  {cell(row)}
                </th>
              ) : (
                <td key={head} role="cell" className={cellClass}>
                  {cell(row)}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
