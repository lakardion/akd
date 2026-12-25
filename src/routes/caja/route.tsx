import { Link, Outlet, createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '../../components/page-header.tsx';

const tabs = [
  { to: '/caja/por-cobrar', label: 'Por cobrar' },
  { to: '/caja/por-pagar', label: 'Por pagar' },
  { to: '/caja/movimientos', label: 'Movimientos' },
] as const;

function Cash() {
  return (
    <section className="flex w-full flex-col pb-4">
      <div className="px-4 pt-5 pb-4 lg:px-6">
        <PageHeader title="Caja" />
      </div>
      <nav aria-label="Caja" className="flex border-b border-axis px-2 lg:px-6">
        {tabs.map(({ to, label }) => (
          <Link
            key={to}
            to={to}
            className="-mb-px flex h-11 items-center rounded-t-lg border border-transparent px-2 font-semibold text-muted-foreground -outline-offset-2 hover:text-foreground aria-[current]:border-axis aria-[current]:border-b-background aria-[current]:font-bold aria-[current]:text-foreground max-sm:grow max-sm:justify-center sm:px-6"
          >
            {label}
          </Link>
        ))}
      </nav>
      <Outlet />
    </section>
  );
}

export const Route = createFileRoute('/caja')({ component: Cash });
