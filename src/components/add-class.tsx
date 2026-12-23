import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { trpc } from '../trpc.ts';
import { PillButton } from './button.tsx';
import { ClassForm, type Person } from './class-form.tsx';
import { Modal } from './modal.tsx';

/** Tells what is missing to add a class, with a link to the page of each. */
const Blocked = () => (
  <p role="status" className="rounded-lg bg-accent-500 p-2 text-sm italic">
    Para agregar una clase hacen falta un{' '}
    <Link to="/profesores" className="underline">
      profesor activo
    </Link>{' '}
    y un{' '}
    <Link to="/precios/profesores" className="underline">
      precio de profesor
    </Link>
    .
  </p>
);

/** The button for a new class, with its dialog. `student` and `teacher` are filled in. */
export function AddClass({
  student,
  teacher,
  disabled = false,
}: {
  student?: Person;
  teacher?: Person;
  disabled?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const teacherCount = useQuery(trpc.teachers.count.queryOptions());
  const teacherRates = useQuery(
    trpc.rates.hourRates.queryOptions({ type: 'TEACHER' }),
  );
  const isBlocked = teacherCount.data === 0 || teacherRates.data?.length === 0;
  const close = () => setIsOpen(false);
  return (
    <>
      {isBlocked && <Blocked />}
      <PillButton
        disabled={disabled || isBlocked}
        onClick={() => setIsOpen(true)}
      >
        Agregar clase
      </PillButton>
      {isOpen && (
        <Modal title="Agregar clase" onClose={close}>
          <ClassForm student={student} teacher={teacher} onClose={close} />
        </Modal>
      )}
    </>
  );
}
