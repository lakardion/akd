import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/profesores/')({
  component: () => <p>Profesores</p>,
});
