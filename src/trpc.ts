import { MutationCache, QueryClient } from '@tanstack/react-query';
import { TRPCClientError, createTRPCClient, httpBatchLink } from '@trpc/client';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import superjson from 'superjson';
import type { AppRouter } from './server/router/index.ts';

const RELOADED = 'akd-reloaded';

/** An expired Access session answers 401: reload once so Access signs in again. */
export const apiFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  if (response.ok) {
    sessionStorage.removeItem(RELOADED);
  } else if (response.status === 401 && !sessionStorage.getItem(RELOADED)) {
    sessionStorage.setItem(RELOADED, '1');
    location.reload();
  }
  return response;
};

/** A failed input check is one too, with JSON as its text: a form must catch it first. */
export const isRefusal = (
  error: unknown,
): error is TRPCClientError<AppRouter> =>
  error instanceof TRPCClientError && error.data?.code === 'BAD_REQUEST';

/** The text to show for a failed request, if it failed. */
export const errorText = (error: unknown) => {
  if (!error) return undefined;
  return isRefusal(error) ? error.message : 'Algo salió mal. Probá de nuevo.';
};

/** A write is pending until the queries on the screen are fresh again. A refused one refreshes them too, but shows its reason at once. */
export const queryClient: QueryClient = new QueryClient({
  mutationCache: new MutationCache({
    onSuccess: () => queryClient.invalidateQueries(),
    onError: () => void queryClient.invalidateQueries(),
  }),
  defaultOptions: {
    queries: { retry: (count, error) => count < 1 && !isRefusal(error) },
  },
});

export const client = createTRPCClient<AppRouter>({
  links: [
    httpBatchLink({
      url: '/api/trpc',
      transformer: superjson,
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      fetch: apiFetch,
    }),
  ],
});

export const trpc = createTRPCOptionsProxy<AppRouter>({ client, queryClient });
