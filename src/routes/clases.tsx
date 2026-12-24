import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/clases')({
  component: () => <p>Clases</p>,
});
