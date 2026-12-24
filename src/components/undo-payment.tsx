import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import {
  day,
  fullName,
  hoursText,
  methodLabels,
  moneyText,
  type Method,
} from '../format.ts';
import { errorText, trpc } from '../trpc.ts';
import { ConfirmDialog } from './confirm-dialog.tsx';
import { toast } from './ui/toast.tsx';

/**
 * The step before the undo of a cobro. It is open from its mount, and
 * `onClose` runs after it faded out, so the caller renders it only while it
 * is wanted.
 */
export function UndoPayment({
  payment,
  student,
  onClose,
}: {
  payment: {
    id: string;
    value: string;
    hours: string;
    date: Date;
    paymentMethod: Method;
    isDebtPayment: boolean;
  };
  student: { name: string; lastName: string };
  onClose: () => void;
}) {
  const [open, setOpen] = useState(true);
  const undo = useMutation(trpc.payments.undo.mutationOptions());
  const value = moneyText(payment.value);
  return (
    <ConfirmDialog
      open={open}
      onClose={() => setOpen(false)}
      onClosed={onClose}
      title={
        <>
          ¿Deshacer el cobro de <s>{value}</s>?
        </>
      }
      confirm={undo.isPending ? 'Deshaciendo…' : 'Deshacer cobro'}
      isPending={undo.isPending}
      error={errorText(undo.error)}
      onConfirm={() =>
        undo.mutate(
          { id: payment.id },
          {
            onSuccess: () => {
              setOpen(false);
              toast.success(`Deshiciste el cobro de ${value}.`);
            },
          },
        )
      }
    >
      <span className="block">
        {fullName(student)}, {day(payment.date)},{' '}
        {methodLabels[payment.paymentMethod].toLowerCase()}.
      </span>
      <span className="block text-muted-foreground">
        {payment.isDebtPayment
          ? 'Las clases que pagó se vuelven a deber. Si alguna cambió después, la diferencia sale de las horas a favor.'
          : `${hoursText(payment.hours)} salen de las horas a favor.`}
      </span>
    </ConfirmDialog>
  );
}
