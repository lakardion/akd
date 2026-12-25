import { skipToken, useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { fullName } from '../format.ts';
import { client, errorText, isRefusal, trpc } from '../trpc.ts';
import { ListField } from './fields.tsx';
import { PersonPicker, type Person } from './person-picker.tsx';
import { ErrorState } from './states.tsx';

export type ClassFilterValue = {
  profesor?: string;
  alumno?: string;
  pago?: 'pagada' | 'impaga';
};

function TeacherFilter({
  id,
  onChange,
}: {
  id?: string;
  onChange: (change: ClassFilterValue) => void;
}) {
  const teachers = useQuery(trpc.teachers.list.queryOptions());
  const select = useRef<HTMLSelectElement>(null);
  return (
    <div>
      <ListField
        ref={select}
        label="Profesor"
        value={id ?? ''}
        onChange={(event) =>
          onChange({ profesor: event.target.value || undefined })
        }
      >
        <option value="">Todos</option>
        {id && !teachers.data?.some((teacher) => teacher.id === id) && (
          <option value={id}>
            {teachers.isPending ? 'Cargando…' : 'Profesor desconocido'}
          </option>
        )}
        {teachers.data?.map((teacher) => (
          <option key={teacher.id} value={teacher.id}>
            {fullName(teacher)}
            {!teacher.isActive && ' (inactivo)'}
          </option>
        ))}
      </ListField>
      {teachers.error && (
        <ErrorState
          isRetrying={teachers.isFetching}
          onRetry={() => {
            /** The error goes away while the list loads, and the button with it. */
            select.current?.focus();
            void teachers.refetch();
          }}
        >
          {errorText(teachers.error)}
        </ErrorState>
      )}
    </div>
  );
}

const searchStudents = async (query: string, signal: AbortSignal) =>
  (await client.students.allSearch.query({ query }, { signal })).students;

function StudentFilter({
  id,
  onChange,
}: {
  id?: string;
  onChange: (change: ClassFilterValue) => void;
}) {
  const student = useQuery(
    trpc.students.single.queryOptions(id ? { id } : skipToken, { gcTime: 0 }),
  );
  /** `undefined` follows the address. `null` is somebody typing. A person is a choice that the address does not have yet. */
  const [picked, setPicked] = useState<Person | null>();
  const [seen, setSeen] = useState(id);
  if (id !== seen) {
    setSeen(id);
    if (picked?.id !== id) setPicked(undefined);
  }
  return (
    <PersonPicker
      label="Alumno"
      placeholder={id && student.isPending ? 'Cargando…' : 'Buscar alumno'}
      search={searchStudents}
      value={picked === undefined ? (student.data ?? null) : picked}
      onChange={(person) => {
        setPicked(person);
        if (person && person.id !== id) onChange({ alumno: person.id });
      }}
      onAbandon={() => onChange({ alumno: undefined })}
      error={
        picked === undefined
          ? isRefusal(student.error)
            ? 'Alumno desconocido.'
            : errorText(student.error)
          : undefined
      }
    />
  );
}

export function ClassFilters({
  value,
  onChange,
}: {
  value: ClassFilterValue;
  onChange: (change: ClassFilterValue) => void;
}) {
  return (
    <div className="grid max-w-4xl gap-4 sm:grid-cols-3">
      <TeacherFilter id={value.profesor} onChange={onChange} />
      <StudentFilter id={value.alumno} onChange={onChange} />
      <ListField
        label="Pago al profesor"
        value={value.pago ?? ''}
        onChange={(event) =>
          onChange({
            pago: (event.target.value || undefined) as ClassFilterValue['pago'],
          })
        }
      >
        <option value="">Todas</option>
        <option value="impaga">Sin pagar</option>
        <option value="pagada">Pagadas</option>
      </ListField>
    </div>
  );
}
