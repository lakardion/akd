import { ArrowDown, ArrowDownWideNarrow, Search } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { words } from '../format.ts';
import { PageHeader } from './page-header.tsx';
import { Bone, Skeleton } from './states.tsx';
import { Input } from './ui/input.tsx';
import {
  SegmentedControl,
  SegmentedControlItem,
} from './ui/segmented-control.tsx';

/** The classes of a head cell of a people table. The head sticks to the top of `main`. */
export const headCell =
  'sticky top-0 z-1 border-b-2 border-axis bg-muted py-2.5 align-bottom text-sm font-semibold';

/** The classes of a body cell. Below `lg` the row is a card and has no cell borders. */
export const bodyCell = 'lg:border-b lg:align-middle';

/** A text button whose press area covers the nearest `relative` parent. */
export const RowButton = ({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    className="text-left underline-offset-4 after:absolute after:inset-0 hover:underline"
    onClick={onClick}
  >
    {children}
  </button>
);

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

/** A button in a head cell. The caller puts `aria-sort` on the head cell. The negative margin keeps its 24 px box from lifting the label above the other head labels. */
export const SortButton = ({
  isOn,
  onClick,
  children,
}: {
  isOn: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="-my-0.5 inline-flex min-h-6 items-center gap-1 underline-offset-4 hover:underline"
  >
    {children}
    {isOn && <ArrowDown aria-hidden className="size-3.5" />}
  </button>
);

/** Below `lg` it stands in for the strip and the sort buttons. */
export const Band = ({
  children,
  sort,
  isOn,
  onSort,
}: {
  children: ReactNode;
  sort: string;
  isOn: boolean;
  onSort: () => void;
}) => (
  <div className="flex flex-wrap items-center justify-between gap-x-3 border-b-2 border-axis bg-muted py-1 pr-1 pl-4 lg:hidden">
    <p className="text-sm">{children}</p>
    <button
      type="button"
      aria-pressed={isOn}
      onClick={onSort}
      className="flex h-11 scroll-mt-20 items-center gap-2 rounded-lg px-3 text-sm font-semibold aria-pressed:bg-foreground aria-pressed:text-background"
    >
      <ArrowDownWideNarrow aria-hidden className="size-4.5" />
      {sort}
    </button>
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

/** The top of a people list: the title, the search, the filters and the main action. Below `lg` the search row sticks to the top. */
export const ListHeader = ({
  title,
  search,
  filters,
  action,
}: {
  title: string;
  search: ReactNode;
  filters: ReactNode;
  action: ReactNode;
}) => (
  <PageHeader title={title} isList>
    <div className="sticky top-0 z-2 flex gap-2 bg-background px-4 py-3 lg:contents">
      {search}
      <div className="lg:order-last lg:ml-auto">{action}</div>
    </div>
    <div className="px-4 pb-3 lg:contents">{filters}</div>
  </PageHeader>
);

/** `value` is the text of the address. The router updates it in a transition, so a controlled field would jump back while the user types. The draft holds the text until the field loses the focus. */
export function SearchField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
}) {
  const [draft, setDraft] = useState<string>();
  return (
    <div className="relative min-w-0 grow lg:max-w-80">
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-4.5 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label={label}
        placeholder="Buscar por nombre"
        className="pl-10"
        value={draft ?? value}
        onChange={(e) => {
          setDraft(e.target.value);
          onChange(e.target.value);
        }}
        onBlur={() => setDraft(undefined)}
      />
    </div>
  );
}

/** A short choice with a count on each item. A count that is not there yet shows a dash. */
export function Filters<T extends string>({
  label,
  value,
  onChange,
  items,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  items: { value: T; label: string; count?: number }[];
}) {
  return (
    <SegmentedControl
      aria-label={label}
      value={value}
      onValueChange={(next) => next && onChange(next as T)}
    >
      {items.map((item) => (
        <SegmentedControlItem
          key={item.value}
          value={item.value}
          className="px-1.5 max-lg:h-13 max-lg:scroll-mt-20 max-lg:flex-col-reverse max-lg:gap-0 max-lg:text-sm sm:px-2.5 xl:px-3.5"
        >
          {item.label} <b>{item.count ?? '—'}</b>
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}
