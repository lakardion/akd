import { QueryClient } from '@tanstack/react-query';
import { createTRPCClient, httpBatchLink } from '@trpc/client';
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

export const queryClient = new QueryClient();

export const trpc = createTRPCOptionsProxy<AppRouter>({
  client: createTRPCClient<AppRouter>({
    links: [
      httpBatchLink({
        url: '/api/trpc',
        transformer: superjson,
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        fetch: apiFetch,
      }),
    ],
  }),
  queryClient,
});
