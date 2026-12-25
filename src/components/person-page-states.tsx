import { ButtonLink } from './button-link.tsx';
import { HistoryBones } from './month-history.tsx';
import { PageHeader } from './page-header.tsx';
import { PersonPage } from './person-page.tsx';
import { Bone, ErrorState, ErrorText, Skeleton } from './states.tsx';

const people = {
  '/alumnos': {
    title: 'Alumno',
    missing: 'El alumno no existe.',
    link: 'Ver alumnos',
  },
  '/profesores': {
    title: 'Profesor',
    missing: 'El profesor no existe.',
    link: 'Ver profesores',
  },
} as const;

/** The page of a person while it loads, or after a load that failed with `error`. */
export function PersonPagePending({
  to,
  error,
  onRetry,
}: {
  to: keyof typeof people;
  error?: string;
  onRetry: () => void;
}) {
  return (
    <PersonPage
      to={to}
      title={people[to].title}
      about={!error && <Bone className="w-2/3" />}
      account={
        !error && (
          <Skeleton className="flex flex-col gap-3">
            <Bone className="h-8 w-1/2" />
            <Bone className="w-1/4" />
          </Skeleton>
        )
      }
      actions={
        !error && (
          <>
            <Bone className="h-11 grow lg:h-10" />
            <Bone className="h-11 grow lg:h-10" />
          </>
        )
      }
      details={
        error ? (
          <ErrorState onRetry={onRetry}>{error}</ErrorState>
        ) : (
          <div aria-hidden className="flex flex-col gap-3 border-t py-4">
            <Bone className="h-5 w-1/3" />
            <Bone className="w-2/3" />
            <Bone className="w-1/2" />
          </div>
        )
      }
      history={!error && <HistoryBones hasHead />}
    />
  );
}

/** The page of a person who does not exist. */
export function PersonMissing({ to }: { to: keyof typeof people }) {
  return (
    <div className="flex w-full max-w-2xl flex-col items-start gap-3 p-4">
      <PageHeader title={people[to].title} />
      <ErrorText>{people[to].missing}</ErrorText>
      <ButtonLink to={to} activeOptions={{ exact: true }}>
        {people[to].link}
      </ButtonLink>
    </div>
  );
}
