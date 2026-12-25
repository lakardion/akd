import { zodResolver } from '@hookform/resolvers/zod';
import { skipToken, useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { hours, typed } from '../amounts.ts';
import { errorText, trpc } from '../trpc.ts';
import { PillButton } from './button.tsx';
import { owes } from './charge-sheet.tsx';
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

/** The button for new hours, with its dialog. It hides its button while a debt is open. */
export function AddPayment({
  student,
}: {
  student: { id: string; debtHours: string };
}) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      {!owes(student) && (
        <PillButton onClick={() => setIsOpen(true)}>Agregar pago</PillButton>
      )}
      {isOpen && (
        <Modal title="Agregar pago" onClose={close}>
          <HoursPayment studentId={student.id} onClose={close} />
        </Modal>
      )}
    </>
  );
}
