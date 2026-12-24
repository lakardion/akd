import type { ReactNode } from 'react';
import { words } from '../format.ts';
import { Bone, Skeleton } from './states.tsx';

/** The classes of a head cell of a people table. The head sticks to the top of `main`. */
export const headCell =
  'sticky top-0 z-1 border-b-2 border-axis bg-muted py-2.5 align-bottom text-sm font-semibold';

/** The classes of a body cell. Below `lg` the row is a card and has no cell borders. */
export const bodyCell = 'lg:border-b lg:align-middle';

/** The rows of a people table while they load. */
export const ListSkeleton = () => (
  <Skeleton>
    {Array.from({ length: 12 }, (_, i) => (
      <div
        key={i}
        className="flex h-16 items-center justify-between border-b px-4 lg:h-11 lg:px-6"
      >
        <Bone className={i % 3 ? 'w-1/4' : 'w-1/3'} />
        <Bone className="w-1/5" />
      </div>
    ))}
  </Skeleton>
);

/** The totals above a people table. It is hidden below `lg`, where there is no room for it. */
export const SummaryStrip = ({ children }: { children: ReactNode }) => (
  <dl className="hidden border-t px-6 lg:flex">{children}</dl>
);

/** One total of a `SummaryStrip`, with an optional note under the value. */
export const Fact = ({
  label,
  note,
  children,
}: {
  label: string;
  note?: string;
  children: ReactNode;
}) => (
  <div className="grow border-l py-2.5 pl-4 first:border-0 first:pl-0">
    <dt className="text-sm text-muted-foreground">{label}</dt>
    <dd>
      <span className="text-xl leading-7 font-bold">{children}</span>
      {note && (
        <span className="block text-sm text-muted-foreground">{note}</span>
      )}
    </dd>
  </div>
);

const letterOf = (lastName: string) =>
  words(lastName)[0]?.[0]?.toUpperCase() ?? '';

/** The first letter of each surname, and an empty text when the row before has the same one. The rows come sorted by surname. */
export const initials = (rows: { lastName: string }[]) =>
  rows.map((row, i) => {
    const letter = letterOf(row.lastName);
    return i > 0 && letter === letterOf(rows[i - 1]!.lastName) ? '' : letter;
  });
