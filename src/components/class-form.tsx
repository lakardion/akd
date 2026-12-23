import { zodResolver } from '@hookform/resolvers/zod';
import {
  keepPreviousData,
  skipToken,
  useMutation,
  useQuery,
} from '@tanstack/react-query';
import type { inferRouterOutputs } from '@trpc/server';
import { format, startOfToday } from 'date-fns';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { hours, rate, typed } from '../amounts.ts';
import type { AppRouter } from '../server/router/index.ts';
import { errorText, trpc } from '../trpc.ts';
import { PillButton } from './button.tsx';
import { DatePicker } from './form/date-picker.tsx';
import { Input } from './form/input.tsx';
import { SearchPicker } from './form/search-picker.tsx';
import { Select } from './form/select.tsx';
import { ValidationError } from './form/validation-error.tsx';

const required = z.string().min(1, 'Requerido');
const option = z.object({ value: z.string(), label: z.string() });

/** Gives the facts of the class as the API takes them. */
const classFacts = z
  .object({
    day: z.date(),
    time: required,
    teacher: option
      .nullable()
      .transform((teacher) => teacher?.value ?? '')
      .pipe(required),
    teacherRateId: required,
    hours: typed(hours),
    students: z.array(option),
  })
  .transform(({ day, time, teacher, students, ...rest }) => ({
    ...rest,
    date: new Date(`${format(day, 'yyyy-MM-dd')}T${time}`),
    teacherId: teacher,
    students: students.map((student) => ({ studentId: student.value })),
  }));

export type Person = { id: string; name: string; lastName: string };

const toOption = (person: Person) => ({
  value: person.id,
  label: `${person.lastName} ${person.name}`,
});

type ClassSession = inferRouterOutputs<AppRouter>['classSessions']['single'];

/** Gives a saved class as the values of the form. */
const toValues = (saved: ClassSession): z.input<typeof classFacts> => ({
  day: saved.date,
  time: format(saved.date, 'HH:mm'),
  teacher: toOption({
    id: saved.teacherId,
    name: saved.teacherName,
    lastName: saved.teacherLastName,
  }),
  teacherRateId: saved.teacherRateId,
  hours: saved.hours,
  students: saved.students.map(toOption),
});

/**
 * The form for a new class, with `student` and `teacher` filled in, or for the
 * edit of `saved`.
 */
export function ClassForm({
  saved,
  student,
  teacher,
  onClose,
}: {
  saved?: ClassSession;
  student?: Person;
  teacher?: Person;
  onClose: () => void;
}) {
  const [teacherQuery, setTeacherQuery] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  /** With `gcTime` 0 a new form never offers a person who was just deactivated. */
  const teachers = useQuery(
    trpc.teachers.search.queryOptions({ query: teacherQuery }, { gcTime: 0 }),
  );
  const students = useQuery(
    trpc.students.allSearch.queryOptions(
      { query: studentQuery, activeOnly: true },
      { gcTime: 0 },
    ),
  );
  const teacherRates = useQuery(
    trpc.rates.hourRates.queryOptions({ type: 'TEACHER' }, { gcTime: 0 }),
  );
  /**
   * The rate of the saved class comes first, also when it is inactive now. It
   * shows the price that the class keeps, not the one of the price list.
   */
  const rateOptions = [
    ...(saved
      ? [
          {
            id: saved.teacherRateId,
            description: saved.teacherRateDescription,
            rate: saved.teacherRate,
          },
        ]
      : []),
    ...(teacherRates.data ?? []).filter((r) => r.id !== saved?.teacherRateId),
  ];
  const create = useMutation(trpc.classSessions.create.mutationOptions());
  const update = useMutation(trpc.classSessions.update.mutationOptions());
  const isSaving = create.isPending || update.isPending;

  const form = useForm({
    resolver: zodResolver(classFacts),
    defaultValues: saved
      ? toValues(saved)
      : {
          day: startOfToday(),
          time: '08:00',
          teacher: teacher ? toOption(teacher) : null,
          teacherRateId: '',
          hours: '',
          students: student ? [toOption(student)] : [],
        },
  });
  /** The debt rates by student id. A rate stays here when its field goes away. */
  const [rates, setRates] = useState<Record<string, string>>({});
  const [rateErrors, setRateErrors] = useState<Record<string, string>>({});

  const values = useWatch({ control: form.control });
  const facts = classFacts.safeParse(values).data;
  /**
   * The last answer stays while a new one loads. During the save it is off, or
   * the refresh after the save would show the debts of a second class. A
   * refused save turns it on again, which loads the balances that changed.
   * With `gcTime` 0 a form that opens again never shows the debts from before
   * the last save.
   */
  const preview = useQuery(
    trpc.classSessions.preview.queryOptions(
      facts?.students.length ? { ...facts, id: saved?.id } : skipToken,
      { placeholderData: keepPreviousData, gcTime: 0, enabled: !isSaving },
    ),
  );
  const chosen = new Set(values.students?.map((student) => student.value));
  const debtors = (preview.data ?? []).filter((d) => chosen.has(d.studentId));

  const save = form.handleSubmit((input) => {
    const errors: Record<string, string> = {};
    const typedRates: Record<string, string> = {};
    for (const { studentId } of debtors) {
      const text = rates[studentId]?.trim();
      /** The server refuses a missing rate, with the names. */
      if (!text) continue;
      const result = typed(rate).safeParse(text);
      if (result.success) typedRates[studentId] = result.data;
      else errors[studentId] = result.error.issues[0]!.message;
    }
    setRateErrors(errors);
    if (Object.keys(errors).length) return;
    const session = {
      ...input,
      students: input.students.map(({ studentId }) => ({
        studentId,
        rate: typedRates[studentId],
      })),
    };
    if (saved)
      update.mutate({ ...session, id: saved.id }, { onSuccess: onClose });
    else create.mutate(session, { onSuccess: onClose });
  });
  const { errors } = form.formState;

  return (
    <form onSubmit={save} className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <Controller
          name="day"
          control={form.control}
          render={({ field }) => (
            <DatePicker
              label="Fecha"
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
        <Input
          label="Hora"
          type="time"
          error={errors.time?.message}
          {...form.register('time')}
        />
      </div>
      <Controller
        name="teacher"
        control={form.control}
        render={({ field, fieldState }) => (
          <SearchPicker
            label="Profesor"
            placeholder="Buscar profesor..."
            value={field.value}
            onValueChange={field.onChange}
            options={teachers.data?.map(toOption) ?? []}
            isLoading={teachers.isPending}
            onSearch={setTeacherQuery}
            error={fieldState.error?.message ?? errorText(teachers.error)}
          />
        )}
      />
      <Select
        label="Precio del profesor"
        error={errors.teacherRateId?.message ?? errorText(teacherRates.error)}
        {...form.register('teacherRateId')}
      >
        <option value="">Elegir precio</option>
        {rateOptions.map((price) => (
          <option key={price.id} value={price.id}>
            {price.description} ($ {price.rate})
          </option>
        ))}
      </Select>
      <Input
        label="Horas"
        inputMode="decimal"
        error={errors.hours?.message}
        {...form.register('hours')}
      />
      <Controller
        name="students"
        control={form.control}
        render={({ field }) => (
          <SearchPicker
            multiple
            label="Alumnos"
            placeholder="Buscar alumnos..."
            value={field.value}
            onValueChange={field.onChange}
            options={students.data?.students.map(toOption) ?? []}
            isLoading={students.isPending}
            onSearch={setStudentQuery}
            error={errorText(students.error)}
          />
        )}
      />
      {debtors.map(({ studentId, name, lastName, hours: missingHours }) => (
        <Input
          key={studentId}
          label={`Precio por hora de la deuda de ${lastName} ${name} (${missingHours} h)`}
          inputMode="decimal"
          value={rates[studentId] ?? ''}
          onChange={(e) => {
            setRates({ ...rates, [studentId]: e.target.value });
            setRateErrors({ ...rateErrors, [studentId]: '' });
          }}
          error={rateErrors[studentId]}
        />
      ))}
      {debtors.some((d) => !rates[d.studentId]?.trim()) && (
        <p
          role="status"
          className="rounded-lg bg-accent-500 p-2 text-sm italic"
        >
          Algunos alumnos no tienen horas suficientes para esta clase. Escribí
          el precio por hora de su deuda.
        </p>
      )}
      <ValidationError
        message={errorText(preview.error ?? create.error ?? update.error)}
      />
      <div className="flex gap-2">
        <PillButton type="submit" variant="accent" isLoading={isSaving}>
          {saved ? 'Guardar' : 'Agregar'}
        </PillButton>
        <PillButton variant="accent" onClick={onClose}>
          Cancelar
        </PillButton>
      </div>
    </form>
  );
}
