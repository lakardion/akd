import { useQuery } from '@tanstack/react-query';
import { Link, Outlet, createRootRoute } from '@tanstack/react-router';
import { AkdPhrase } from '../components/akd-phrase.tsx';
import { Toaster } from '../components/ui/toast.tsx';
import { trpc } from '../trpc.ts';

const routes = [
  { to: '/alumnos', label: 'alumnos' },
  { to: '/profesores', label: 'profesores' },
  { to: '/precios', label: 'precios' },
  { to: '/clases', label: 'Clases' },
] as const;

function Root() {
  const me = useQuery(trpc.me.queryOptions());
  return (
    <div className="flex h-screen flex-col">
      <header className="w-full pb-1 text-accent-900">
        <section className="flex w-full justify-between p-2">
          <Link to="/" className="flex items-baseline gap-2">
            <AkdPhrase size={150} className="fill-primary-600" />
            <span className="bg-linear-to-r from-primary to-blackish bg-clip-text text-transparent">
              Reg&amp;Stats
            </span>
          </Link>
          <section className="flex items-baseline gap-3">
            {me.data ? (
              <>
                <span>{me.data.email}</span>
                <a href={me.data.logoutUrl}>Logout</a>
              </>
            ) : (
              me.isError && <span>No se pudo cargar el usuario</span>
            )}
          </section>
        </section>
        <nav className="flex w-full gap-3 border border-gray-200 border-b-blackish-900/50 p-2">
          {routes.map((r) => (
            <Link
              key={r.to}
              to={r.to}
              className="capitalize hover:text-primary-500/75"
              activeProps={{ className: 'text-primary-500' }}
            >
              {r.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="flex grow justify-center overflow-hidden">
        <Outlet />
      </main>
      <Toaster />
    </div>
  );
}

export const Route = createRootRoute({ component: Root });
