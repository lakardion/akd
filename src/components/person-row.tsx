import { Pencil, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { errorText } from '../trpc.ts';
import { IconButton } from './button.tsx';
import { ValidationError } from './form/validation-error.tsx';
import { Switch } from './switch.tsx';

/** A list row with the edit and delete buttons and the active switch. */
export function PersonRow({
  id,
  name,
  isActive,
  active,
  onOpen,
  children,
}: {
  id: string;
  name: string;
  isActive: boolean;
  /** The `active` mutation of the page. */
  active: {
    isPending: boolean;
    variables?: { isActive: boolean };
    error: unknown;
    mutate: (input: { id: string; isActive: boolean }) => void;
  };
  onOpen: (type: 'edit' | 'delete') => void;
  /** The content on the left, dimmed when inactive. */
  children: ReactNode;
}) {
  return (
    <li className="rounded-md bg-gray-300 px-2 py-3 sm:px-20">
      <div className="flex items-center justify-between gap-2">
        <div
          className={`flex items-center gap-2 ${isActive ? '' : 'opacity-50'}`}
        >
          {children}
        </div>
        <div className="flex items-center gap-1">
          <IconButton label={`Editar a ${name}`} onClick={() => onOpen('edit')}>
            <Pencil size={20} />
          </IconButton>
          <IconButton
            label={`Eliminar a ${name}`}
            onClick={() => onOpen('delete')}
          >
            <Trash2 size={20} />
          </IconButton>
          <Switch
            label={`${name} está activo`}
            checked={
              active.isPending && active.variables
                ? active.variables.isActive
                : isActive
            }
            disabled={active.isPending}
            onChange={(checked) => active.mutate({ id, isActive: checked })}
          />
        </div>
      </div>
      <ValidationError message={errorText(active.error)} />
    </li>
  );
}
