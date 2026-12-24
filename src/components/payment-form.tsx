import { startOfToday } from 'date-fns';
import { useState, type ReactNode } from 'react';
import { PillButton } from './button.tsx';
import { DatePicker } from './form/date-picker.tsx';
import { Select } from './form/select.tsx';
import { ValidationError } from './form/validation-error.tsx';

export const methodLabels = { CASH: 'Efectivo', TRANSFER: 'Transferencia' };
type PaymentMethod = keyof typeof methodLabels;

/** What every payment has: date, method and total. The children choose what it pays. */
export function PaymentForm({
  total,
  error,
  isPending,
  onSave,
  onClose,
  children,
}: {
  /** The amount that the server computed. */
  total?: string;
  error?: string;
  /** During the save, and while the total loads: nobody saves an amount that is not on the screen. */
  isPending: boolean;
  onSave: (payment: { date: Date; paymentMethod: PaymentMethod }) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const [date, setDate] = useState(startOfToday);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ date, paymentMethod });
      }}
      className="flex flex-col gap-2"
    >
      <DatePicker label="Fecha" value={date} onChange={setDate} />
      {children}
      <Select
        label="Medio de pago"
        value={paymentMethod}
        onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
      >
        {Object.entries(methodLabels).map(([method, label]) => (
          <option key={method} value={method}>
            {label}
          </option>
        ))}
      </Select>
      <p role="status" className="py-2 text-center text-3xl">
        Total: {total === undefined ? '—' : `$ ${total}`}
      </p>
      <ValidationError message={error} />
      <div className="flex gap-2">
        <PillButton type="submit" variant="accent" isLoading={isPending}>
          Agregar
        </PillButton>
        <PillButton variant="accent" onClick={onClose}>
          Cancelar
        </PillButton>
      </div>
    </form>
  );
}
