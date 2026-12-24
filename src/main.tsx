import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createRouter } from '@tanstack/react-router';
import { createRoot } from 'react-dom/client';
import { routeTree } from './routeTree.gen.ts';
import { queryClient } from './trpc.ts';
import './styles/globals.css';

const router = createRouter({
  routeTree,
  scrollRestoration: true,
  /** The page scrolls inside `main` of `AppShell`. */
  scrollToTopSelectors: ['#contenido'],
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
