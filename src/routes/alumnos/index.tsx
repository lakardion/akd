import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { ValidationError } from '../../components/form/validation-error.tsx';
import { PageHeader } from '../../components/page-header.tsx';
import { SearchInput } from '../../components/search-input.tsx';
import { Spinner } from '../../components/spinner.tsx';
import {
  DeleteStudent,
  StudentMenu,
  StudentSheet,
  type Student,
} from '../../components/student-actions.tsx';
import { Button } from '../../components/ui/button.tsx';
import { fullName, matches } from '../../format.ts';
import { studentStatus } from '../../student-status.ts';
import { errorText, trpc } from '../../trpc.ts';

function StudentRow({
  student,
  onOpen,
}: {
  student: Student;
  onOpen: (type: 'edit' | 'delete') => void;
}) {
  const status = studentStatus(student);
  return (
    <li className="flex items-center gap-2 border-b py-1">
      {student.isActive && (
        <span
          role="img"
          aria-label={status.label}
          title={status.label}
          className={`size-3 shrink-0 cursor-help rounded-full ${status.color}`}
        />
      )}
      <Link
        to="/alumnos/$id"
        params={{ id: student.id }}
        className={`min-w-0 wrap-anywhere hover:underline ${student.isActive ? '' : 'text-muted-foreground'}`}
      >
        {fullName(student)}
      </Link>
      {!student.isActive && (
        <span className="text-sm text-muted-foreground">Inactivo</span>
      )}
      <div className="ml-auto shrink-0">
        <StudentMenu student={student} onOpen={onOpen} />
      </div>
    </li>
  );
}

function Students() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<
    { type: 'create' } | { type: 'edit' | 'delete'; student: Student }
  >();
  const list = useQuery(trpc.students.list.queryOptions());
  const students = list.data?.filter((student) =>
    matches(fullName(student), query),
  );
  /** A dialog that fades out calls this after a newer one opened, so it clears only its own. */
  const close = () => setOpen((now) => (now === open ? undefined : now));

  return (
    <section className="flex w-full max-w-2xl flex-col gap-3 p-4">
      <PageHeader title="Alumnos">
        <Button onClick={() => setOpen({ type: 'create' })}>
          Agregar alumno
        </Button>
      </PageHeader>
      <SearchInput label="Buscar alumnos" onSearch={setQuery} />
      <div className="flex grow flex-col items-center gap-3 overflow-auto">
        {list.isPending && <Spinner />}
        {students?.length === 0 && <p>No hay alumnos para mostrar</p>}
        <ul className="flex w-full flex-col">
          {students?.map((student) => (
            <StudentRow
              key={student.id}
              student={student}
              onOpen={(type) => setOpen({ type, student })}
            />
          ))}
        </ul>
        <ValidationError message={errorText(list.error)} />
      </div>
      {open?.type === 'create' && <StudentSheet key="create" onClose={close} />}
      {open?.type === 'edit' && (
        <StudentSheet
          key={`edit-${open.student.id}`}
          student={open.student}
          onClose={close}
        />
      )}
      {open?.type === 'delete' && (
        <DeleteStudent
          key={`delete-${open.student.id}`}
          student={open.student}
          onClose={close}
        />
      )}
    </section>
  );
}

export const Route = createFileRoute('/alumnos/')({ component: Students });
