import { cn } from 'cn';
import { useEffect, type ReactNode } from 'react';
import { PersonName } from './values.tsx';

/** The heading of a page, which also names the tab. Show it while the page loads and after an error too. `children` is the main action. `isList` makes it the top of a list: on a phone the title is only for screen readers and the children flow into the page. */
export function PageHeader({
  title,
  person,
  isList,
  children,
}: {
  title: string;
  /** Shows the name of a person in place of `title`, which still names the tab. */
  person?: { name: string; lastName: string };
  isList?: boolean;
  children?: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} · La Academia`;
  }, [title]);
  return (
    <header
      className={
        isList
          ? 'contents lg:flex lg:flex-wrap lg:items-center lg:gap-4 lg:px-6 lg:py-4 xl:gap-6'
          : 'flex flex-wrap items-center justify-between gap-x-4 gap-y-3'
      }
    >
      <h1
        className={cn(
          'min-w-0 text-[28px] leading-tight wrap-anywhere [font-stretch:125%]',
          person ? 'font-medium' : 'font-extrabold',
          isList && 'max-lg:sr-only',
        )}
      >
        {person ? <PersonName person={person} /> : title}
      </h1>
      {children}
    </header>
  );
}
