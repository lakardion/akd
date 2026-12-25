import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { PillButton } from '../../components/button.tsx';
import { ValidationError } from '../../components/form/validation-error.tsx';
import { PageHeader } from '../../components/page-header.tsx';
import { SearchInput } from '../../components/search-input.tsx';
import { Spinner } from '../../components/spinner.tsx';
import {
  DeleteTeacher,
  TeacherMenu,
  TeacherSheet,
  type Teacher,
  type TeacherDialog,
} from '../../components/teacher-actions.tsx';
import { PersonName } from '../../components/values.tsx';
import { fullName, matches } from '../../format.ts';
import { errorText, trpc } from '../../trpc.ts';

function Teachers() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<
    { type: 'create' } | { type: TeacherDialog; teacher: Teacher }
  >();
  const list = useQuery(trpc.teachers.list.queryOptions());
  const teachers = list.data?.filter((teacher) =>
    matches(fullName(teacher), query),
  );
  /** A dialog that fades out calls this after a newer one opened, so it clears only its own. */
  const close = () => setOpen((now) => (now === open ? undefined : now));

  return (
    <section className="flex w-full max-w-2xl flex-col gap-3 p-4">
      <PageHeader title="Profesores" />
      <PillButton onClick={() => setOpen({ type: 'create' })}>
        Agregar profesor
      </PillButton>
      <SearchInput label="Buscar profesores" onSearch={setQuery} />
      <div className="flex grow flex-col items-center gap-3 overflow-auto">
        {list.isPending && <Spinner />}
        {teachers?.length === 0 && <p>No hay profesores para mostrar</p>}
        <ul className="flex w-full flex-col gap-3">
          {teachers?.map((teacher) => (
            <li
              key={teacher.id}
              className="flex items-center justify-between gap-2 rounded-md bg-gray-300 px-2 py-3 sm:px-20"
            >
              <span
                className={`flex flex-wrap items-center gap-2 ${teacher.isActive ? '' : 'opacity-50'}`}
              >
                <Link
                  to="/profesores/$id"
                  params={{ id: teacher.id }}
                  className="hover:underline"
                >
                  <PersonName person={teacher} />
                </Link>
                {!teacher.isActive && (
                  <span className="text-sm font-semibold">Inactivo</span>
                )}
              </span>
              <TeacherMenu
                teacher={teacher}
                onOpen={(type) => setOpen({ type, teacher })}
              />
            </li>
          ))}
        </ul>
        <ValidationError message={errorText(list.error)} />
      </div>
      {open?.type === 'create' && <TeacherSheet key="create" onClose={close} />}
      {open?.type === 'edit' && (
        <TeacherSheet
          key={`edit-${open.teacher.id}`}
          teacher={open.teacher}
          onClose={close}
        />
      )}
      {open?.type === 'delete' && (
        <DeleteTeacher
          key={`delete-${open.teacher.id}`}
          teacher={open.teacher}
          onClose={close}
        />
      )}
    </section>
  );
}

export const Route = createFileRoute('/profesores/')({ component: Teachers });
