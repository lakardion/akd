import { useId, useState } from 'react';
import { Controller } from 'react-hook-form';
import { day, fullName, hoursText, moneyText, times } from '../format.ts';
import { client } from '../trpc.ts';
import { showNearest } from './charge-sheet.tsx';
import { DayField, ListField, TextField } from './fields.tsx';
import { FormSheet } from './form-sheet.tsx';
import { PeoplePicker, PersonPicker } from './person-picker.tsx';
import { toast } from './ui/toast.tsx';
import { useClassForm, type ClassFormSource } from './use-class-form.ts';
import { PersonName } from './values.tsx';

const titles = {
  new: 'Agregar clase',
  edit: 'Editar clase',
  copy: 'Duplicar clase',
};

const searchTeachers = (query: string, signal: AbortSignal) =>
  client.teachers.search.query({ query }, { signal });

const searchStudents = async (query: string, signal: AbortSignal) =>
  (
    await client.students.allSearch.query(
      { query, activeOnly: true },
      { signal },
    )
  ).students;

/**
 * The form of a class, as a sheet. It is open from its mount, and `onClose`
 * runs after it faded out.
 */
export function ClassSheet({
  source,
  onClose,
}: {
  source: ClassFormSource;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(true);
  const debtsId = useId();
  const {
    form,
    save,
    isSaving,
    isChecking,
    isDirty,
    rateOptions,
    rateOptionsError,
    debtors,
    refusal,
  } = useClassForm(source, ({ teacher, date, hours }) => {
    setOpen(false);
    toast.success(
      `${source.type === 'edit' ? 'Guardaste' : 'Agregaste'} la clase de ${fullName(teacher)}, ${day(date)}, ${times(date, hours)}.`,
    );
  });
  const { control, register, formState } = form;
  const { errors } = formState;
  return (
    <FormSheet
      open={open}
      onClose={() => setOpen(false)}
      onClosed={onClose}
      title={titles[source.type]}
      isDirty={isDirty}
      isPending={isSaving}
      canSave={!isChecking}
      error={refusal}
      total={
        <p
          role="status"
          className="basis-full text-sm text-muted-foreground sm:basis-auto"
        >
          {isChecking ? 'Revisando las horas…' : '\u00a0'}
        </p>
      }
      submit={isSaving ? 'Guardando…' : 'Guardar clase'}
      onSubmit={save}
    >
      <Controller
        name="day"
        control={control}
        render={({ field }) => (
          <DayField
            label="Fecha"
            value={field.value}
            onChange={field.onChange}
            error={errors.day?.message}
          />
        )}
      />
      <TextField
        label="Hora de inicio"
        type="time"
        error={errors.time?.message}
        {...register('time')}
      />
      <TextField
        label="Duración (h)"
        inputMode="decimal"
        error={errors.hours?.message}
        {...register('hours')}
      />
      <Controller
        name="teacher"
        control={control}
        render={({ field }) => (
          <PersonPicker
            label="Profesor"
            placeholder="Buscar profesor"
            search={searchTeachers}
            value={field.value}
            onChange={field.onChange}
            error={errors.teacher?.message}
          />
        )}
      />
      <ListField
        label="Precio del profesor por hora"
        error={errors.teacherRateId?.message ?? rateOptionsError}
        {...register('teacherRateId')}
      >
        <option value="">Elegí un precio</option>
        {rateOptions.map((price) => (
          <option key={price.id} value={price.id}>
            {price.description} · {moneyText(price.rate)}
          </option>
        ))}
      </ListField>
      <Controller
        name="students"
        control={control}
        render={({ field }) => (
          <PeoplePicker
            label="Alumnos (opcional)"
            placeholder="Buscar alumnos"
            search={searchStudents}
            value={field.value}
            onChange={field.onChange}
          />
        )}
      />
      {debtors.length > 0 && (
        <section
          ref={showNearest}
          aria-labelledby={debtsId}
          className="rounded-lg border"
        >
          <div className="flex flex-col gap-1 border-b bg-muted p-3">
            <h3 id={debtsId} className="font-semibold">
              Horas que faltan
            </h3>
            <p role="status" className="text-sm text-muted-foreground">
              Las horas que faltan se anotan como deuda. Completá un precio por
              alumno.
            </p>
          </div>
          <ul className="divide-y">
            {debtors.map((debtor) => (
              <li key={debtor.studentId} className="flex flex-col gap-2 p-3">
                <p>
                  <PersonName person={debtor} />
                  <span className="block text-sm text-muted-foreground">
                    Le faltan {hoursText(debtor.hours)}
                  </span>
                </p>
                <TextField
                  label="Precio por hora"
                  aria-label={`Precio por hora de ${fullName(debtor)}`}
                  inputMode="decimal"
                  value={debtor.rate}
                  onChange={(event) => debtor.setRate(event.target.value)}
                  error={debtor.error}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </FormSheet>
  );
}
