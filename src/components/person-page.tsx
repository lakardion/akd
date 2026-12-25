import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { PageHeader } from './page-header.tsx';

/** The page of one person: the pane with the facts and the actions, and the history beside it, or below it on a phone. `--actions-height` is the height of the sticky actions, so a focused control scrolls clear of them. A `data-reason` text in the actions makes the bar higher and takes a line of its own. */
export function PersonPage({
  to,
  title,
  person,
  about,
  menu,
  account,
  actions,
  details,
  history,
}: {
  to: '/alumnos' | '/profesores';
  title: string;
  person?: { name: string; lastName: string };
  about?: ReactNode;
  menu?: ReactNode;
  account?: ReactNode;
  actions?: ReactNode;
  details?: ReactNode;
  history?: ReactNode;
}) {
  return (
    <div className="w-full grow [--actions-height:4.5rem] has-data-reason:[--actions-height:9rem] lg:grid lg:grid-cols-[minmax(19rem,32%)_minmax(0,1fr)]">
      <div
        data-slot="person-pane"
        className="contents lg:block lg:border-r lg:bg-accent"
      >
        <div className="contents lg:sticky lg:top-0 lg:block lg:max-h-dvh lg:overflow-y-auto">
          <div className="flex flex-col gap-3 bg-accent px-4 pt-2 pb-5 lg:px-6">
            <div className="flex items-center justify-between gap-2">
              <Link
                to={to}
                activeOptions={{ exact: true }}
                className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline-offset-4 hover:underline lg:min-h-10"
              >
                <ArrowLeft aria-hidden className="size-4" />
                {to === '/alumnos' ? 'Alumnos' : 'Profesores'}
              </Link>
              {menu}
            </div>
            <PageHeader title={title} person={person} />
            {about && (
              <div className="text-sm wrap-anywhere text-muted-foreground">
                {about}
              </div>
            )}
          </div>
          {account && (
            <div className="border-t border-axis bg-muted px-4 py-4 lg:px-6">
              {account}
            </div>
          )}
          {actions && (
            <div className="sticky top-0 z-2 flex flex-wrap gap-2 border-t bg-accent px-4 py-3 lg:static lg:px-6 [&>[data-reason]]:basis-full [&>button]:grow [&>button]:px-2">
              {actions}
            </div>
          )}
          {details && (
            <div className="bg-accent px-4 lg:px-6 max-lg:[&_:is(a,button,summary)]:scroll-mt-(--actions-height)">
              {details}
            </div>
          )}
        </div>
      </div>
      {history && (
        <section
          id="historial"
          tabIndex={-1}
          aria-label="Historial"
          className="min-w-0 scroll-mt-(--actions-height) p-4 outline-none lg:p-6 max-lg:[&_button]:scroll-mt-(--actions-height)"
        >
          {history}
        </section>
      )}
    </div>
  );
}
