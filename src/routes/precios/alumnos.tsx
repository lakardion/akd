import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/precios/alumnos')({
  component: () => <p>Precios</p>,
});
