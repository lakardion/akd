import { zodResolver } from '@hookform/resolvers/zod';
import {
  keepPreviousData,
  skipToken,
  useMutation,
  useQuery,
} from '@tanstack/react-query';
import type { inferRouterOutputs } from '@trpc/server';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { asTyped, hours, product, rate, typed } from '../amounts.ts';
import { instant, isoDay, time } from '../format.ts';
import type { AppRouter } from '../server/router/index.ts';
import { errorText, trpc } from '../trpc.ts';
import type { Person } from './person-picker.tsx';

type ClassDetail = inferRouterOutputs<AppRouter>['classSessions']['detail'];

/** What opens the form. A copy is a new class, one week after the saved one. */
export type ClassFormSource =
  | {
      type: 'new';
      student?: Person;
      teacher?: Person;
      day?: string;
      time?: string;
    }
  | { type: 'edit' | 'copy'; from: ClassDetail };

/** The date of a copy. The offset of Argentina is fixed, so a week is always this long. */
export const copyDate = (date: Date) =>
  new Date(date.getTime() + 7 * 86_400_000);

const required = (text: string) => z.string().min(1, text);
const person = z.object({
  id: z.string(),
  name: z.string(),
  lastName: z.string(),
});

/** Gives the facts of the class as the API takes them. */
export const classFacts = z
  .object({
    day: required('Elegí una fecha.'),
    time: required('Escribí la hora.'),
    teacher: person
      .nullable()
      .transform((teacher) => teacher?.id ?? '')
      .pipe(required('Elegí un profesor.')),
    teacherRateId: required('Elegí un precio.'),
    hours: typed(hours, 'Escribí la duración.'),
    students: z.array(person),
  })
  .transform(({ day, time, teacher, students, ...rest }) => ({
    ...rest,
    date: instant(day, time),
    teacherId: teacher,
    students: students.map((student) => ({ studentId: student.id })),
  }));

/** Gives the values that the form starts with. */
export function startValues(
  source: ClassFormSource,
): z.input<typeof classFacts> {
  if (source.type === 'new')
    return {
      day: source.day ?? isoDay(),
      time: source.time ?? '08:00',
      teacher: source.teacher ?? null,
      teacherRateId: '',
      hours: '',
      students: source.student ? [source.student] : [],
    };
  const { from } = source;
  const date = source.type === 'copy' ? copyDate(from.date) : from.date;
  return {
    day: isoDay(date),
    time: time(date),
    teacher: {
      id: from.teacherId,
      name: from.teacherName,
      lastName: from.teacherLastName,
    },
    teacherRateId: from.teacherRateId,
    hours: asTyped(from.hours),
    students: from.students,
  };
}

/** A debt cannot have the price 0. */
const withPrice = <T extends { rate: string }>(rows: T[]) =>
  rows.filter((row) => Number(row.rate) > 0);

/** The logic of the class form, for a new class or for the edit of `source.from`. */
export function useClassForm(
  source: ClassFormSource,
  onSaved: (saved: {
    id: string;
    teacher: Person;
    date: Date;
    hours: string;
  }) => void,
) {
  const saved = source.type === 'edit' ? source.from : undefined;
  const teacherRates = useQuery(
    trpc.rates.hourRates.queryOptions({ type: 'TEACHER' }, { gcTime: 0 }),
  );
  const studentRates = useQuery(
    trpc.rates.hourRates.queryOptions(
      { type: 'STUDENT' },
      { gcTime: 0, select: withPrice },
    ),
  );
  const create = useMutation(trpc.classSessions.create.mutationOptions());
  const update = useMutation(trpc.classSessions.update.mutationOptions());
  const isSaving = create.isPending || update.isPending;

  const form = useForm({
    resolver: zodResolver(classFacts),
    defaultValues: startValues(source),
    shouldFocusError: false,
  });
  /** The debt rates by student id. A rate stays here when its field goes away. */
  const [rates, setRates] = useState<Record<string, string>>({});

  const values = useWatch({ control: form.control });
  /** The debts do not depend on the day or the start time, so a typed day asks nothing. */
  const facts = classFacts.safeParse({
    ...values,
    day: isoDay(),
    time: '00:00',
  }).data;
  const isSent = form.formState.submitCount > 0;
  /**
   * The last answer stays while a new one loads. During the save and after it
   * it is off, or the refresh would show the debts of a second class while the
   * sheet fades out. A refused save turns it on again, which loads the
   * balances that changed. With `gcTime` 0 a form that opens again never shows
   * the debts from before the last save.
   */
  const preview = useQuery(
    trpc.classSessions.preview.queryOptions(
      facts?.students.length ? { ...facts, id: saved?.id } : skipToken,
      {
        placeholderData: keepPreviousData,
        gcTime: 0,
        enabled: ![create, update].some((m) => m.isPending || m.isSuccess),
      },
    ),
  );

  /**
   * The rate of the saved class comes first, also when it is inactive now. It
   * shows the price that the class keeps, not the one of the price list. A copy
   * shows it only until the list is there.
   */
  const kept =
    source.type === 'edit' ||
    (source.type === 'copy' && teacherRates.data === undefined)
      ? source.from
      : undefined;
  const rateOptions = [
    ...(kept
      ? [
          {
            id: kept.teacherRateId,
            description: kept.teacherRateDescription,
            rate: kept.teacherRate,
          },
        ]
      : []),
    ...(teacherRates.data ?? []).filter((r) => r.id !== kept?.teacherRateId),
  ];
  const isRateGone =
    teacherRates.isSuccess &&
    Boolean(values.teacherRateId) &&
    !rateOptions.some((r) => r.id === values.teacherRateId);
  useEffect(() => {
    if (isRateGone) form.setValue('teacherRateId', '');
  }, [isRateGone, form]);

  const classHours = typed(hours).safeParse(values.hours).data;
  const option = rateOptions.find((r) => r.id === values.teacherRateId);
  const teacherPay =
    classHours && option
      ? product(classHours, option.rate, values.students?.length ?? 0)
      : undefined;

  const chosen = new Set(values.students?.map((student) => student.id));
  const debtors = (preview.data ?? [])
    .filter((d) => chosen.has(d.studentId))
    .map((d) => {
      const text = rates[d.studentId] ?? '';
      const result = typed(rate, 'Escribí el precio por hora.').safeParse(text);
      return {
        ...d,
        rate: text,
        typedRate: result.data,
        amount: result.data ? product(d.hours, result.data) : undefined,
        error: isSent ? result.error?.issues[0]?.message : undefined,
        setRate: (next: string) =>
          setRates((all) => ({ ...all, [d.studentId]: next })),
      };
    });

  const save = form.handleSubmit((input) => {
    if (debtors.some((d) => d.typedRate === undefined)) return;
    /** The fields stay editable during the save, so the toast reads them now. */
    const teacher = form.getValues('teacher')!;
    const onSuccess = ({ id }: { id: string }) =>
      onSaved({ id, teacher, date: input.date, hours: input.hours });
    const session = {
      ...input,
      students: input.students.map(({ studentId }) => ({
        studentId,
        rate: debtors.find((d) => d.studentId === studentId)?.typedRate,
      })),
    };
    if (saved) update.mutate({ ...session, id: saved.id }, { onSuccess });
    else create.mutate(session, { onSuccess });
  });

  const saveError = errorText(create.error ?? update.error);
  return {
    form,
    save,
    isSaving,
    isDirty:
      form.formState.isDirty ||
      source.type === 'copy' ||
      Object.values(rates).some(Boolean),
    rateOptions,
    rateList: teacherRates,
    studentRates,
    teacherPay,
    preview,
    debtors,
    /** The check has its own place, so a text that it shares with the save shows once. */
    refusal: saveError === errorText(preview.error) ? undefined : saveError,
  };
}
