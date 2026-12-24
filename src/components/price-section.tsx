import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { errorText } from '../trpc.ts';
import { IconButton, PillButton } from './button.tsx';
import { ConfirmForm } from './confirm-form.tsx';
import { Input } from './form/input.tsx';
import { ValidationError } from './form/validation-error.tsx';
import { Modal } from './modal.tsx';
import { Spinner } from './spinner.tsx';

type Values<K extends string> = Record<K | 'description', string>;
type Price<K extends string> = Values<K> & { id: string };
type Fields<K extends string> = Record<
  K,
  { label: string; schema: z.ZodType<string, string> }
>;

function PriceForm<K extends string>({
  fields,
  price,
  onSave,
  onClose,
}: {
  fields: Fields<K>;
  price?: Price<K>;
  onSave: (values: Values<K>, id?: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const all: Fields<string> = {
    ...fields,
    description: {
      label: 'Nombre descriptivo',
      schema: z.string().trim().min(1, 'Requerido'),
    },
  };
  const names = Object.keys(all);
  const save = useMutation({
    mutationFn: (values: Values<K>) => onSave(values, price?.id),
  });
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(
      z.object(
        Object.fromEntries(names.map((name) => [name, all[name]!.schema])),
      ),
    ),
    defaultValues: price as Record<string, string> | undefined,
  });
  return (
    <form
      onSubmit={handleSubmit((values) =>
        save.mutate(values as Values<K>, { onSuccess: onClose }),
      )}
      className="flex flex-col gap-2"
    >
      {names.map((name) => (
        <Input
          key={name}
          label={all[name]!.label}
          inputMode={name === 'description' ? 'text' : 'decimal'}
          error={formState.errors[name]?.message}
          {...register(name)}
        />
      ))}
      <ValidationError message={errorText(save.error)} />
      <div className="flex gap-2">
        <PillButton type="submit" variant="accent" isLoading={save.isPending}>
          {price ? 'Guardar' : 'Agregar'}
        </PillButton>
        <PillButton variant="accent" onClick={onClose}>
          Cancelar
        </PillButton>
      </div>
    </form>
  );
}

function DeletePrice({
  body,
  onDelete,
  onClose,
}: {
  body: string;
  onDelete: () => Promise<unknown>;
  onClose: () => void;
}) {
  const remove = useMutation({ mutationFn: onDelete });
  return (
    <ConfirmForm
      body={body}
      onConfirm={() => remove.mutate(undefined, { onSuccess: onClose })}
      onCancel={onClose}
      error={errorText(remove.error)}
      isConfirming={remove.isPending}
    />
  );
}

/** The list of one kind of price, with its add, edit and delete dialogs. */
export function PriceSection<K extends string>({
  title,
  noun,
  list,
  fields,
  show,
  onSave,
  onDelete,
  deleteText = (description) => `Se elimina «${description}».`,
}: {
  title: string;
  /** Names one price in the buttons and the dialogs. */
  noun: string;
  list: { data?: Price<NoInfer<K>>[]; isPending: boolean; error: unknown };
  /** The amounts of the form. The description comes after them. */
  fields: Fields<K>;
  /** The amounts of a row. */
  show: (price: Price<K>) => string;
  /** Edits the price with this id, or adds one. */
  onSave: (values: Values<K>, id?: string) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
  /** Replaces the text of the delete dialog. */
  deleteText?: (description: string) => string;
}) {
  const [dialog, setDialog] = useState<
    { type: 'create' } | { type: 'edit' | 'delete'; price: Price<K> }
  >();
  const close = () => setDialog(undefined);
  const titles = {
    create: `Agregar ${noun}`,
    edit: `Editar ${noun}`,
    delete: `¿Eliminar ${noun}?`,
  };

  return (
    <section className="flex flex-1 flex-col gap-3 rounded-lg bg-accent-100 p-3 shadow-lg">
      <h2 className="text-center text-2xl">{title}</h2>
      <PillButton onClick={() => setDialog({ type: 'create' })}>
        {titles.create}
      </PillButton>
      {list.isPending && <Spinner />}
      {list.data?.length === 0 && <p>No hay precios para mostrar</p>}
      <ul className="flex flex-col gap-1">
        {list.data?.map((price) => (
          <li key={price.id} className="flex items-center gap-3">
            <div className="min-w-0 grow break-words">
              <p>{price.description}</p>
              <p className="text-sm">{show(price)}</p>
            </div>
            <span className="flex shrink-0 gap-1">
              <IconButton
                label={`Editar ${price.description}`}
                onClick={() => setDialog({ type: 'edit', price })}
              >
                <Pencil size={20} />
              </IconButton>
              <IconButton
                label={`Eliminar ${price.description}`}
                onClick={() => setDialog({ type: 'delete', price })}
              >
                <Trash2 size={20} />
              </IconButton>
            </span>
          </li>
        ))}
      </ul>
      <ValidationError message={errorText(list.error)} />
      {dialog && (
        <Modal title={titles[dialog.type]} onClose={close}>
          {dialog.type === 'delete' ? (
            <DeletePrice
              body={deleteText(dialog.price.description)}
              onDelete={() => onDelete(dialog.price.id)}
              onClose={close}
            />
          ) : (
            <PriceForm
              fields={fields}
              price={dialog.type === 'edit' ? dialog.price : undefined}
              onSave={onSave}
              onClose={close}
            />
          )}
        </Modal>
      )}
    </section>
  );
}
