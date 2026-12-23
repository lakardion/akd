import { Link, Outlet, createFileRoute } from '@tanstack/react-router';

const tabs = [
  { to: '/precios/alumnos', label: 'Alumnos' },
  { to: '/precios/profesores', label: 'Profesores' },
] as const;

function Prices() {
  return (
    <section className="flex w-full max-w-2xl flex-col gap-3 overflow-auto p-4">
      <h1 className="text-center text-2xl">Precios</h1>
      <nav
        aria-label="Precios"
        className="flex shrink-0 overflow-hidden rounded-full border border-blackish-600"
      >
        {tabs.map(({ to, label }) => (
          <Link
            key={to}
            to={to}
            replace
            className="flex-1 text-center -outline-offset-2"
            activeProps={{ className: 'bg-primary-700 text-white' }}
            inactiveProps={{
              className: 'bg-blackish-50 hover:bg-primary-400 hover:text-white',
            }}
          >
            {label}
          </Link>
        ))}
      </nav>
      <Outlet />
    </section>
  );
}

export const Route = createFileRoute('/precios')({ component: Prices });
