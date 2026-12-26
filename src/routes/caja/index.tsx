import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/caja/')({
  beforeLoad: () => {
    throw redirect({ to: '/caja/por-cobrar' });
  },
});
