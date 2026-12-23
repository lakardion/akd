import { PillButton } from './button.tsx';
import { ValidationError } from './form/validation-error.tsx';

export const ConfirmForm = ({
  body,
  onConfirm,
  onCancel,
  error,
  isConfirming,
}: {
  body: string;
  onConfirm: () => void;
  onCancel: () => void;
  error?: string;
  isConfirming: boolean;
}) => (
  <>
    <p className="text-center text-sm">{body}</p>
    <ValidationError message={error} />
    <div className="flex gap-3">
      <PillButton onClick={onConfirm} isLoading={isConfirming}>
        Confirmar
      </PillButton>
      <PillButton onClick={onCancel}>Cancelar</PillButton>
    </div>
  </>
);
