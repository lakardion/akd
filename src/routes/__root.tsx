import { Outlet, createRootRoute } from '@tanstack/react-router';
import { AppShell } from '../components/app-shell.tsx';
import { ButtonLink } from '../components/button-link.tsx';
import { PageHeader } from '../components/page-header.tsx';
import { Toaster } from '../components/ui/toast.tsx';

const Root = () => (
  <>
    <AppShell>
      <Outlet />
    </AppShell>
    <Toaster />
  </>
);

const NotFound = () => (
  <section className="flex flex-col items-start gap-4 p-4 lg:px-6">
    <PageHeader title="Página no encontrada" />
    <p>No hay ninguna página en esta dirección.</p>
    <ButtonLink to="/">Ir a Hoy</ButtonLink>
  </section>
);

export const Route = createRootRoute({
  component: Root,
  notFoundComponent: NotFound,
});
