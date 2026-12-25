import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { trpc } from '../trpc.ts';
import { ClassSheet } from './class-sheet.tsx';
import type { Person } from './person-picker.tsx';
import { Button } from './ui/button.tsx';

/** Tells what is missing to add a class, with a link to the page of each. */
const Blocked = () => (
  <>
    Para agregar una clase hacen falta un{' '}
    <Link to="/profesores" className="underline">
      profesor activo
    </Link>{' '}
    y un{' '}
    <Link to="/precios/profesores" className="underline">
      precio de profesor
    </Link>
    .
  </>
);

/** True while a class cannot be added, because there is no teacher or no teacher price. */
export function useIsAddBlocked() {
  const teacherCount = useQuery(trpc.teachers.count.queryOptions());
  const teacherRates = useQuery(
    trpc.rates.hourRates.queryOptions({ type: 'TEACHER' }),
  );
  return teacherCount.data === 0 || teacherRates.data?.length === 0;
}

/** The button for a new class, with its sheet. `student` and `teacher` are filled in. */
export function AddClass({
  student,
  teacher,
  reason,
  variant = 'default',
}: {
  student?: Person;
  teacher?: Person;
  /** Why the button is off, as a text. */
  reason?: string;
  variant?: 'default' | 'outline';
}) {
  const [isOpen, setIsOpen] = useState(false);
  const reasonId = useId();
  const isBlocked = useIsAddBlocked();
  return (
    <>
      <Button
        variant={variant}
        disabled={Boolean(reason) || isBlocked}
        aria-describedby={reason || isBlocked ? reasonId : undefined}
        onClick={() => setIsOpen(true)}
      >
        Agregar clase
      </Button>
      {(reason || isBlocked) && (
        <p
          data-reason
          id={reasonId}
          role="status"
          className="text-sm text-muted-foreground"
        >
          {reason ?? <Blocked />}
        </p>
      )}
      {isOpen && (
        <ClassSheet
          source={{ type: 'new', student, teacher }}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}
