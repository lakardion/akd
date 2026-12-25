import { useMutation } from '@tanstack/react-query';
import { Undo2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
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
import { Button } from './ui/button.tsx';
import { toast } from './ui/toast.tsx';

/** The outline "Deshacer" button of a history row. `label` is its name for a screen reader. */
export const UndoButton = ({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) => (
  <Button
    variant="outline"
    size="sm"
    className="mt-1.5"
    aria-label={label}
    onClick={onClick}
  >
    <Undo2 aria-hidden />
    Deshacer
  </Button>
);

/**
 * The step before the undo of a payment. It is open from its mount, and
 * `onClose` runs after it faded out, so the caller renders it only while it
 * is wanted. `children` say what comes back.
 */
function UndoDialog({
  kind,
  payment,
  person,
  isPending,
  error,
  onUndo,
  onClose,
  children,
}: {
  kind: 'cobro' | 'pago';
  payment: { value: string; date: Date; paymentMethod: Method };
  person: { name: string; lastName: string };
  isPending: boolean;
  error: unknown;
  onUndo: (onSuccess: () => void) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const value = moneyText(payment.value);
  return (
    <ConfirmDialog
      open={open}
      onClose={() => setOpen(false)}
      onClosed={onClose}
      title={
        <>
          ¿Deshacer el {kind} de <s>{value}</s>?
        </>
      }
      confirm={isPending ? 'Deshaciendo…' : `Deshacer ${kind}`}
      isPending={isPending}
      error={errorText(error)}
      onConfirm={() =>
        onUndo(() => {
          setOpen(false);
          toast.success(`Deshiciste el ${kind} de ${value}.`);
        })
      }
    >
      <span className="block">
        {fullName(person)}, {day(payment.date)},{' '}
        {methodLabels[payment.paymentMethod].toLowerCase()}.
      </span>
      <span className="block text-muted-foreground">{children}</span>
    </ConfirmDialog>
  );
}

/** The step before the undo of a cobro. */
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
  const undo = useMutation(trpc.payments.undo.mutationOptions());
  return (
    <UndoDialog
      kind="cobro"
      payment={payment}
      person={student}
      isPending={undo.isPending}
      error={undo.error}
      onUndo={(onSuccess) => undo.mutate({ id: payment.id }, { onSuccess })}
      onClose={onClose}
    >
      {payment.isDebtPayment
        ? 'Las clases que pagó se vuelven a deber. Si alguna cambió después, la diferencia sale de las horas a favor.'
        : `${hoursText(payment.hours)} salen de las horas a favor.`}
    </UndoDialog>
  );
}

/** The step before the undo of a payment to a teacher. */
export function UndoTeacherPayment({
  payment,
  teacher,
  onClose,
}: {
  payment: {
    id: string;
    value: string;
    date: Date;
    paymentMethod: Method;
    classCount: number;
  };
  teacher: { name: string; lastName: string };
  onClose: () => void;
}) {
  const undo = useMutation(trpc.teacherPayments.undo.mutationOptions());
  return (
    <UndoDialog
      kind="pago"
      payment={payment}
      person={teacher}
      isPending={undo.isPending}
      error={undo.error}
      onUndo={(onSuccess) => undo.mutate({ id: payment.id }, { onSuccess })}
      onClose={onClose}
    >
      {payment.classCount === 1
        ? 'Su clase se vuelve a deber y se puede cambiar.'
        : `Sus ${payment.classCount} clases se vuelven a deber y se pueden cambiar.`}
    </UndoDialog>
  );
}
