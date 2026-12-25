import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { useRef } from 'react';
import { z } from 'zod';
import { AddClass } from '../components/add-class.tsx';
import { ClassDetail } from '../components/class-detail.tsx';
import { ClassTable } from '../components/class-list.tsx';
import { PageHeader } from '../components/page-header.tsx';
import { ListSkeleton } from '../components/person-list.tsx';
import { EmptyState, ErrorState, ErrorText } from '../components/states.tsx';
import { Button } from '../components/ui/button.tsx';
import { classesText } from '../format.ts';
import { errorText, trpc } from '../trpc.ts';

const side = 'px-4 lg:px-6';

function Classes() {
  const { clase } = Route.useSearch();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const list = useInfiniteQuery(
    trpc.classSessions.list.infiniteQueryOptions(
      {},
      { getNextPageParam: (page) => page.nextCursor },
    ),
  );
  const classes = list.data?.pages.flatMap((page) => page.classSessions);
  const listRef = useRef<HTMLElement>(null);
  const focusList = () => listRef.current?.focus({ preventScroll: true });
  const loadMore = async () => {
    const { hasNextPage } = await list.fetchNextPage();
    /** The button is gone, so the focus goes to the list unless the user moved it. */
    if (!hasNextPage)
      setTimeout(() => {
        if (document.activeElement === document.body) focusList();
      });
  };

  return (
    <section className="flex w-full flex-col pb-4">
      <div className={`${side} py-4`}>
        <PageHeader title="Clases">
          <AddClass />
        </PageHeader>
      </div>
      <section
        ref={listRef}
        tabIndex={-1}
        aria-label="Lista de clases"
        className="outline-none"
      >
        <p role="status" className="sr-only">
          {classes && `${classesText(classes.length)} en la lista`}
        </p>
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
            <EmptyState action={<AddClass />}>
              Todavía no hay clases.
            </EmptyState>
          </div>
        )}
        {classes && classes.length > 0 && <ClassTable rows={classes} />}
        {list.hasNextPage && (
          <div className="flex flex-wrap items-center justify-center gap-4 px-4 pt-4">
            <Button
              variant="outline"
              disabled={list.isFetching}
              focusableWhenDisabled
              className="aria-disabled:cursor-not-allowed aria-disabled:border-dashed aria-disabled:bg-muted aria-disabled:text-muted-foreground"
              onClick={() => void loadMore()}
            >
              {list.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
            </Button>
            {list.isFetchNextPageError && !list.isFetching && (
              <ErrorText>{errorText(list.error)}</ErrorText>
            )}
          </div>
        )}
        {!list.hasNextPage && classes && classes.length > 0 && (
          <p className="px-4 pt-4 text-center text-muted-foreground">
            No hay más clases.
          </p>
        )}
      </section>
      {clase && (
        <ClassDetail
          key={clase}
          id={clase}
          onClose={() => {
            /** A press elsewhere during the fade must not lead back here. */
            const { pathname, search } = router.latestLocation;
            if (pathname === '/clases' && search.clase === clase)
              void navigate({
                search: (old) => ({ ...old, clase: undefined }),
                replace: true,
                resetScroll: false,
              });
          }}
        />
      )}
    </section>
  );
}

export const Route = createFileRoute('/clases')({
  validateSearch: z.object({ clase: z.uuid().optional().catch(undefined) }),
  component: Classes,
});
