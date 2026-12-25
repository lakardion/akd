import {
  createFileRoute,
  lazyRouteComponent,
  notFound,
} from '@tanstack/react-router';

/** The parts of the UI in their states. The page is not in the build. */
const Gallery = import.meta.env.DEV
  ? lazyRouteComponent(() => import('../components/gallery.tsx'), 'Gallery')
  : undefined;

export const Route = createFileRoute('/componentes')({
  beforeLoad: () => {
    if (!Gallery) throw notFound();
  },
  component: Gallery,
});
