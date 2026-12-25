import { cn } from 'cn';
import { useId, useState } from 'react';
import { Controller } from 'react-hook-form';
import { asTyped } from '../amounts.ts';
import { day, fullName, hoursText, moneyText, times } from '../format.ts';
import { client, errorText } from '../trpc.ts';
import { showNearest } from './charge-sheet.tsx';
import { DayField, ListField, TextField } from './fields.tsx';
import { FormSheet } from './form-sheet.tsx';
import { PeoplePicker, PersonPicker } from './person-picker.tsx';
import { ErrorState } from './states.tsx';
import { Button } from './ui/button.tsx';
import { toast } from './ui/toast.tsx';
import { useClassForm, type ClassFormSource } from './use-class-form.ts';
import { DebtMark, Money, PersonName } from './values.tsx';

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

/** A failed load with its retry. It shows nothing while the query has no error. */
function QueryError({
  query,
}: {
  query: {
    isError: boolean;
    error: unknown;
    isFetching: boolean;
    refetch: () => unknown;
  };
}) {
  if (!query.isError) return null;
  return (
    <ErrorState
      onRetry={() => void query.refetch()}
      isRetrying={query.isFetching}
    >
      {errorText(query.error)}
    </ErrorState>
  );
}

/** The student prices of the list, to fill the debts that have no price yet. */
function ListPrice({
  debtors,
  studentRates,
}: {
  debtors: ReturnType<typeof useClassForm>['debtors'];
  studentRates: ReturnType<typeof useClassForm>['studentRates'];
}) {
  const [chosen, setChosen] = useState('');
  const [applied, setApplied] = useState('');
  const rows = studentRates.data ?? [];
  const price = rows.find((row) => row.id === chosen);
  /** A wrong text is not empty, so the list leaves it as it is. */
  const empty = debtors.filter((debtor) => !debtor.rate.trim());
  return (
    <>
      <QueryError query={studentRates} />
      {rows.length > 0 && (
        <div className="flex flex-col gap-3">
          <ListField
            label="Usar un precio de lista"
            value={chosen}
            onChange={(event) => {
              setChosen(event.target.value);
              setApplied('');
            }}
          >
            <option value="">Elegí un precio</option>
            {rows.map((row) => (
              <option key={row.id} value={row.id}>
                {row.description} · {moneyText(row.rate)}
              </option>
            ))}
          </ListField>
          <div className="flex flex-wrap items-center gap-3">
            {/** The press turns the button off, so it keeps the focus. */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!price || empty.length === 0}
              focusableWhenDisabled
              className="aria-disabled:cursor-not-allowed aria-disabled:border-dashed aria-disabled:bg-muted aria-disabled:text-muted-foreground"
              onClick={() => {
                if (!price) return;
                for (const debtor of empty) debtor.setRate(asTyped(price.rate));
                setApplied(
                  empty.length === 1
                    ? 'Precio aplicado a 1 alumno.'
                    : `Precio aplicado a ${empty.length} alumnos.`,
                );
              }}
            >
              Aplicar a los que faltan
            </Button>
            <p role="status" className="text-sm text-muted-foreground">
              {empty.length === 0 ? applied : ''}
            </p>
          </div>
        </div>
      )}
    </>
  );
}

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
    isDirty,
    rateOptions,
    rateList,
    studentRates,
    teacherPay,
    preview,
    debtors,
    refusal,
  } = useClassForm(source, ({ id, teacher, date, hours }) => {
    setOpen(false);
    const isEdit = source.type === 'edit';
    toast.success(
      `${isEdit ? 'Guardaste' : 'Agregaste'} la clase de ${fullName(teacher)}, ${day(date)}, ${times(date, hours)}.`,
      isEdit
        ? undefined
        : {
            duration: 10_000,
            action: { label: 'Ver clase', href: `/clases?clase=${id}` },
          },
    );
  });
  const isChecking = preview.isFetching;
  const missing = debtors.filter((d) => d.amount === undefined).length;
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
        <div className={cn('basis-full', !preview.isError && 'sm:basis-auto')}>
          <p className="flex items-baseline justify-between gap-x-3 sm:block">
            <span className="text-sm text-muted-foreground">
              Pago al profesor
            </span>{' '}
            <b className="font-bold sm:block">
              <Money value={teacherPay} />
            </b>
          </p>
          {preview.isError ? (
            <QueryError query={preview} />
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              {isChecking ? 'Revisando las horas…' : '\u00a0'}
            </p>
          )}
        </div>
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
        error={errors.teacherRateId?.message}
        {...register('teacherRateId')}
      >
        <option value="">Elegí un precio</option>
        {rateOptions.map((price) => (
          <option key={price.id} value={price.id}>
            {price.description} · {moneyText(price.rate)}
          </option>
        ))}
      </ListField>
      <QueryError query={rateList} />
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
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 id={debtsId} className="font-semibold">
                Horas que faltan
              </h3>
              <p className="text-sm font-semibold">
                {missing > 0 ? (
                  `${missing} sin precio`
                ) : (
                  <>
                    Deuda total{' '}
                    <Money
                      value={debtors.reduce(
                        (sum, d) => sum + (d.amount ?? 0),
                        0,
                      )}
                    />
                  </>
                )}
              </p>
            </div>
            <p role="status" className="text-sm text-muted-foreground">
              Las horas que faltan se anotan como deuda. Completá un precio por
              alumno.
            </p>
            <ListPrice debtors={debtors} studentRates={studentRates} />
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
                <div className="flex flex-wrap items-end gap-3">
                  <div className="min-w-36 flex-1">
                    <TextField
                      label="Precio por hora"
                      aria-label={`Precio por hora de ${fullName(debtor)}`}
                      inputMode="decimal"
                      value={debtor.rate}
                      onChange={(event) => debtor.setRate(event.target.value)}
                      error={debtor.error}
                    />
                  </div>
                  {debtor.amount === undefined ? (
                    <span className="text-sm text-muted-foreground">
                      Debe —
                    </span>
                  ) : (
                    <DebtMark>
                      <Money short value={debtor.amount} />
                    </DebtMark>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </FormSheet>
  );
}
