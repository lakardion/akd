import { useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { useState } from 'react';
import { Controller } from 'react-hook-form';
import { errorText, trpc } from '../trpc.ts';
import { PillButton } from './button.tsx';
import { DatePicker } from './form/date-picker.tsx';
import { Input } from './form/input.tsx';
import { SearchPicker } from './form/search-picker.tsx';
import { Select } from './form/select.tsx';
import { ValidationError } from './form/validation-error.tsx';
import { useClassForm, type ClassFormSource } from './use-class-form.ts';

/** The form for a new class, or for the edit of a saved one. */
export function ClassForm({
  source,
  onClose,
}: {
  source: ClassFormSource;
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
  const {
    form,
    save,
    isSaving,
    rateOptions,
    rateOptionsError,
    debtors,
    refusal,
  } = useClassForm(source, onClose);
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
              value={parseISO(field.value)}
              onChange={(day) => field.onChange(format(day, 'yyyy-MM-dd'))}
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
            options={teachers.data ?? []}
            isLoading={teachers.isPending}
            onSearch={setTeacherQuery}
            error={fieldState.error?.message ?? errorText(teachers.error)}
          />
        )}
      />
      <Select
        label="Precio del profesor"
        error={errors.teacherRateId?.message ?? rateOptionsError}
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
            options={students.data?.students ?? []}
            isLoading={students.isPending}
            onSearch={setStudentQuery}
            error={errorText(students.error)}
          />
        )}
      />
      {debtors.map((debtor) => (
        <Input
          key={debtor.studentId}
          label={`Precio por hora de la deuda de ${debtor.lastName} ${debtor.name} (${debtor.hours} h)`}
          inputMode="decimal"
          value={debtor.rate}
          onChange={(e) => debtor.setRate(e.target.value)}
          error={debtor.error}
        />
      ))}
      {debtors.some((d) => !d.rate.trim()) && (
        <p
          role="status"
          className="rounded-lg bg-accent-500 p-2 text-sm italic"
        >
          Algunos alumnos no tienen horas suficientes para esta clase. Escribí
          el precio por hora de su deuda.
        </p>
      )}
      <ValidationError message={refusal} />
      <div className="flex gap-2">
        <PillButton type="submit" variant="accent" isLoading={isSaving}>
          {source.type === 'edit' ? 'Guardar' : 'Agregar'}
        </PillButton>
        <PillButton variant="accent" onClick={onClose}>
          Cancelar
        </PillButton>
      </div>
    </form>
  );
}
