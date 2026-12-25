import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { z } from 'zod';
import { AddClass } from '../components/add-class.tsx';
import { ClassDetail } from '../components/class-detail.tsx';
import { ClassTable } from '../components/class-list.tsx';
import { PageHeader } from '../components/page-header.tsx';
import { ListSkeleton } from '../components/person-list.tsx';
import { EmptyState, ErrorState } from '../components/states.tsx';
import { Button } from '../components/ui/button.tsx';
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

  return (
    <section className="flex w-full flex-col pb-4">
      <div className={`${side} py-4`}>
        <PageHeader title="Clases">
          <AddClass />
        </PageHeader>
      </div>
      {list.error && (
        <div className={side}>
          <ErrorState
            onRetry={() => void list.refetch()}
            isRetrying={list.isFetching}
          >
            {errorText(list.error)}
          </ErrorState>
        </div>
      )}
      {list.isPending && <ListSkeleton />}
      {classes?.length === 0 && (
        <div className={side}>
          <EmptyState action={<AddClass />}>Todavía no hay clases.</EmptyState>
        </div>
      )}
      {classes && classes.length > 0 && <ClassTable rows={classes} />}
      {list.hasNextPage && (
        <div className="flex justify-center px-4 pt-4">
          <Button
            variant="outline"
            disabled={list.isFetching}
            focusableWhenDisabled
            className="aria-disabled:cursor-not-allowed aria-disabled:border-dashed aria-disabled:bg-muted aria-disabled:text-muted-foreground"
            onClick={() => void list.fetchNextPage()}
          >
            {list.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
          </Button>
        </div>
      )}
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
