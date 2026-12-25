import { useEffect, type ReactNode } from 'react';

/** The heading of a page, which also names the tab. Show it while the page loads and after an error too. `children` is the main action. */
export function PageHeader({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} · La Academia`;
  }, [title]);
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <h1 className="min-w-0 text-[28px] leading-tight font-extrabold wrap-anywhere [font-stretch:125%]">
        {title}
      </h1>
      {children}
    </header>
  );
}
