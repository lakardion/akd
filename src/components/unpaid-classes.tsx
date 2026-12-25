import type { inferRouterOutputs } from '@trpc/server';
import { cn } from 'cn';
import {
  classesText,
  fullName,
  isoDay,
  monthName,
  thisMonth,
  times,
} from '../format.ts';
import type { AppRouter } from '../server/router/index.ts';
import { Checkbox } from './ui/checkbox.tsx';
import { DateText, Hours, Money } from './values.tsx';

type UnpaidClass =
  inferRouterOutputs<AppRouter>['classSessions']['unpaid'][number];

const monthOf = (row: UnpaidClass) => isoDay(row.date).slice(0, 7);

/** A class that is given and from before this month. */
export const isDue = (row: UnpaidClass) =>
  row.isGiven && monthOf(row) < thisMonth();

const margins = 'scroll-mt-14 max-lg:scroll-mb-52';

/** The unpaid classes in a group for each month, and the coming ones last. `onChoose` adds or takes out ids. */
export function UnpaidClasses({
  rows,
  chosen,
  onChoose,
  errorId,
}: {
  rows: UnpaidClass[];
  chosen: ReadonlySet<string>;
  onChoose: (ids: string[], isOn: boolean) => void;
  /** The id of the text that asks for a class. */
  errorId?: string;
}) {
  const groups: { key: string; rows: UnpaidClass[] }[] = [];
  for (const row of rows) {
    const key = row.isGiven ? monthOf(row) : 'coming';
    const group = groups.find((one) => one.key === key);
    if (group) group.rows.push(row);
    else groups.push({ key, rows: [row] });
  }
  groups.sort(
    (a, b) => Number(a.key === 'coming') - Number(b.key === 'coming'),
  );
  return groups.map(({ key, rows }) => {
    const isComing = key === 'coming';
    const month = isComing ? '' : monthName(key);
    const title = isComing
      ? 'Clases futuras'
      : month.charAt(0).toUpperCase() + month.slice(1);
    const note = isComing
      ? 'todavía no se dieron'
      : key === thisMonth()
        ? 'mes en curso'
        : undefined;
    const ids = rows.map((row) => row.id);
    const count = ids.filter((id) => chosen.has(id)).length;
    return (
      <section key={key} aria-label={title}>
        <div className="sticky top-0 z-1 flex min-h-12 items-center gap-3 border-b-2 border-axis bg-muted px-4 lg:px-6">
          <label className="flex min-h-12 grow cursor-pointer items-center gap-3">
            <Checkbox
              className={margins}
              aria-invalid={Boolean(errorId)}
              aria-describedby={errorId}
              checked={
                count === ids.length || (count > 0 ? 'indeterminate' : false)
              }
              onCheckedChange={() => onChoose(ids, count < ids.length)}
            />
            <span className="font-bold">
              {title}
              {note && (
                <span className="font-normal text-muted-foreground">
                  {' '}
                  · {note}
                </span>
              )}
            </span>
          </label>
          <span className="text-right text-sm whitespace-nowrap">
            {count} de {classesText(ids.length)}
          </span>
        </div>
        <ul>
          {rows.map((row) => (
            <li key={row.id}>
              <label
                className={cn(
                  'grid min-h-11 cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 border-b px-4 py-2 hover:bg-accent lg:grid-cols-[auto_13rem_minmax(0,1fr)_11rem_8rem] lg:px-6',
                  isComing && !chosen.has(row.id) && 'text-muted-foreground',
                )}
              >
                <Checkbox
                  className={margins}
                  checked={chosen.has(row.id)}
                  onCheckedChange={(isOn) => onChoose([row.id], isOn === true)}
                />
                <span>
                  <DateText date={row.date} />{' '}
                  <span className="text-muted-foreground">
                    {times(row.date, row.hours)}
                  </span>
                </span>
                <span className="wrap-anywhere text-muted-foreground max-lg:order-last max-lg:col-span-2 max-lg:col-start-2 max-lg:text-sm">
                  {row.students.map(fullName).join(', ')}
                </span>
                <span className="text-right text-sm whitespace-nowrap text-muted-foreground max-lg:hidden">
                  <Hours short value={row.hours} /> × {row.studentCount} ×{' '}
                  <Money short value={row.teacherRate} />
                </span>
                <b className="text-right">
                  <Money value={row.total} />
                </b>
              </label>
            </li>
          ))}
        </ul>
      </section>
    );
  });
}
