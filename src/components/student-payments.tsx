import { zodResolver } from '@hookform/resolvers/zod';
import { skipToken, useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { hours, typed } from '../amounts.ts';
import { errorText, trpc } from '../trpc.ts';
import { PillButton } from './button.tsx';
import { Input } from './form/input.tsx';
import { Select } from './form/select.tsx';
import { Modal } from './modal.tsx';
import { PaymentForm } from './payment-form.tsx';

const required = z.string().min(1, 'Requerido');
const fields = z.object({
  hourRateId: z.string(),
  hours: z.string(),
  hourPackageId: z.string(),
});

/** Only the fields of the chosen kind are checked. */
const purchaseFields = z.discriminatedUnion('kind', [
  fields.extend({
    kind: z.literal('rate'),
    hourRateId: required,
    hours: typed(hours),
  }),
  fields.extend({ kind: z.literal('package'), hourPackageId: required }),
]);

/** Gives the purchase as the API takes it. */
const toPurchase = (values: z.output<typeof purchaseFields>) =>
  values.kind === 'rate'
    ? { hourRateId: values.hourRateId, hours: values.hours }
    : { hourPackageId: values.hourPackageId };

/** With `gcTime` 0 a new form never shows a price from before its last edit. */
function HoursPayment({
  studentId,
  onClose,
}: {
  studentId: string;
  onClose: () => void;
}) {
  const rates = useQuery(
    trpc.rates.hourRates.queryOptions({ type: 'STUDENT' }, { gcTime: 0 }),
  );
  const packages = useQuery(
    trpc.rates.hourPackages.queryOptions(undefined, { gcTime: 0 }),
  );
  const create = useMutation(trpc.payments.create.mutationOptions());
  const { register, handleSubmit, control, formState } = useForm<
    z.input<typeof purchaseFields>,
    unknown,
    z.output<typeof purchaseFields>
  >({
    resolver: zodResolver(purchaseFields),
    defaultValues: {
      kind: 'rate',
      hourRateId: '',
      hours: '',
      hourPackageId: '',
    },
  });
  const { errors } = formState;
  const values = useWatch({ control });
  const facts = purchaseFields.safeParse(values).data;
  const quote = useQuery(
    trpc.payments.quote.queryOptions(facts ? toPurchase(facts) : skipToken, {
      gcTime: 0,
    }),
  );
  return (
    <PaymentForm
      total={quote.isSuccess ? quote.data.value : undefined}
      error={errorText(quote.error ?? create.error)}
      isPending={create.isPending || quote.isFetching}
      onSave={(payment) =>
        handleSubmit((input) => {
          /** After a failed quote no total is on the screen: ask again, save nothing. */
          if (!quote.isSuccess) {
            void quote.refetch();
            return;
          }
          create.mutate(
            { ...payment, studentId, purchase: toPurchase(input) },
            { onSuccess: onClose },
          );
        })()
      }
      onClose={onClose}
    >
      <Select label="Tipo de pago" {...register('kind')}>
        <option value="rate">Precio por hora</option>
        <option value="package">Paquete de horas</option>
      </Select>
      {values.kind === 'package' ? (
        <Select
          label="Paquete"
          error={errors.hourPackageId?.message ?? errorText(packages.error)}
          {...register('hourPackageId')}
        >
          <option value="">Elegir paquete</option>
          {packages.data?.map((pack) => (
            <option key={pack.id} value={pack.id}>
              {pack.description} ({pack.packHours} h, $ {pack.totalValue})
            </option>
          ))}
        </Select>
      ) : (
        <>
          <Select
            label="Precio"
            error={errors.hourRateId?.message ?? errorText(rates.error)}
            {...register('hourRateId')}
          >
            <option value="">Elegir precio</option>
            {rates.data?.map((price) => (
              <option key={price.id} value={price.id}>
                {price.description} ($ {price.rate})
              </option>
            ))}
          </Select>
          <Input
            label="Horas"
            inputMode="decimal"
            error={errors.hours?.message}
            {...register('hours')}
          />
        </>
      )}
    </PaymentForm>
  );
}

function DebtPayment({
  studentId,
  onClose,
}: {
  studentId: string;
  onClose: () => void;
}) {
  const pay = useMutation(trpc.payments.payDebtTotal.mutationOptions());
  /** The page can hold an old debt, so the total shows after a fresh answer. */
  const student = useQuery(
    trpc.students.single.queryOptions({ id: studentId }, { gcTime: 0 }),
  );
  return (
    <PaymentForm
      total={
        student.isSuccess && !student.isFetching
          ? student.data.debtAmount
          : undefined
      }
      error={errorText(student.error ?? pay.error)}
      isPending={pay.isPending || student.isFetching}
      onSave={(payment) => {
        /** A failed answer leaves only the old debt of the page: ask again, save nothing. */
        if (!student.isSuccess) {
          void student.refetch();
          return;
        }
        pay.mutate({ ...payment, studentId }, { onSuccess: onClose });
      }}
      onClose={onClose}
    />
  );
}

/** The button for a payment, with its dialog. A debt is paid before new hours. */
export function AddPayment({
  student,
}: {
  student: { id: string; debtHours: string };
}) {
  /** It stays the same while the dialog is open: the save itself changes the debt. */
  const [dialog, setDialog] = useState<'debt' | 'hours'>();
  /** A small debt can cost `0.00`, so read its hours. */
  const next = Number(student.debtHours) > 0 ? 'debt' : 'hours';
  const titles = { debt: 'Pagar deuda', hours: 'Agregar pago' };
  const close = () => setDialog(undefined);
  return (
    <>
      <PillButton onClick={() => setDialog(next)}>{titles[next]}</PillButton>
      {dialog && (
        <Modal title={titles[dialog]} onClose={close}>
          {dialog === 'debt' ? (
            <DebtPayment studentId={student.id} onClose={close} />
          ) : (
            <HoursPayment studentId={student.id} onClose={close} />
          )}
        </Modal>
      )}
    </>
  );
}
