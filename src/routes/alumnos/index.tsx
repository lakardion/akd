import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/alumnos/')({
  component: () => <p>Alumnos</p>,
});
