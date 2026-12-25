import type { ListAnnouncement } from '@ui-sdk/core/combobox';
import { useAsyncOptions } from '@ui-sdk/react/async-options';
import { useRef, type ComponentProps } from 'react';
import { fullName } from '../format.ts';
import { Labelled, type FieldProps } from './fields.tsx';
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  useComboboxAnchor,
} from './ui/combobox.tsx';
import { PersonName } from './values.tsx';

export type Person = { id: string; name: string; lastName: string };

type PickerProps = FieldProps & {
  placeholder: string;
  /** Asks the server. Pass the signal on, so that a newer search stops this one. */
  search: (query: string, signal: AbortSignal) => Promise<Person[]>;
};

const announcement = (change: ListAnnouncement) => {
  if (change.type === 'removed') return `Quitaste a ${change.label}`;
  if (change.loading) return 'Buscando';
  if (!change.count) return 'Sin resultados';
  return change.count === 1 ? '1 resultado' : `${change.count} resultados`;
};

function useSearch(search: PickerProps['search']) {
  const { items, status, setQuery, reload } = useAsyncOptions<Person>(
    (query, { signal }) => search(query, signal),
    { debounce: 300, immediate: true },
  );
  return {
    /** The library keeps the people of the last search until new ones come, also after an error. */
    items:
      status === 'idle'
        ? items.map((person) => ({ value: person, label: fullName(person) }))
        : [],
    status,
    /** Only typed text is a search. The library also reports the name of a chosen person. */
    onQueryChange: (text: string, { reason }: { reason: string }) =>
      setQuery(reason === 'input-change' ? text : ''),
    /** Asks again after a failed search. */
    onOpenChange: (open: boolean) => {
      if (open && status === 'error') reload();
    },
    filter: false as const,
    itemToValue: (person: Person) => person.id,
    itemToLabel: fullName,
    isItemEqualToValue: (a: Person, b: Person) => a.id === b.id,
    announcement,
  };
}

const PeopleOptions = ({
  anchor,
  isError,
}: Pick<ComponentProps<typeof ComboboxContent>, 'anchor'> & {
  isError: boolean;
}) => (
  <ComboboxContent anchor={anchor}>
    <ComboboxEmpty>
      {({ loading }) =>
        loading
          ? 'Buscando…'
          : isError
            ? 'No se pudo buscar. Probá de nuevo.'
            : 'Sin resultados'
      }
    </ComboboxEmpty>
    <ComboboxList>
      {({ value, label }: { value: Person; label: string }) => (
        <ComboboxItem key={value.id} value={value} label={label}>
          <PersonName person={value} />
        </ComboboxItem>
      )}
    </ComboboxList>
  </ComboboxContent>
);

/** One person, from a search on the server. */
export function PersonPicker({
  label,
  error,
  placeholder,
  search,
  value,
  onChange,
  onAbandon,
}: PickerProps & {
  value: Person | null;
  onChange: (person: Person | null) => void;
  /** The typed text went away with no person chosen. Escape does not count. */
  onAbandon?: () => void;
}) {
  const found = useSearch(search);
  /** The person that the typed text replaces. Escape brings them back. */
  const replaced = useRef<Person | null>(null);
  return (
    <Labelled label={label} error={error}>
      {(control) => (
        <Combobox
          {...found}
          value={value}
          onValueChange={onChange}
          onQueryChange={(text, details) => {
            found.onQueryChange(text, details);
            /** Without this, a save would store the old person. */
            if (details.reason !== 'input-change' || !value) return;
            replaced.current = value;
            onChange(null);
          }}
          onOpenChange={(open, details) => {
            found.onOpenChange(open);
            if (open) return;
            /** A value means that "Back" brought another person in while somebody typed. */
            if (replaced.current && !value) {
              if (details.reason === 'escape-key') onChange(replaced.current);
              else if (details.reason !== 'item-press') onAbandon?.();
            }
            replaced.current = null;
          }}
        >
          <ComboboxInput {...control} placeholder={placeholder} />
          <PeopleOptions isError={found.status === 'error'} />
        </Combobox>
      )}
    </Labelled>
  );
}

/** Any number of people, each one shown with a button that takes them out. */
export function PeoplePicker({
  label,
  error,
  placeholder,
  search,
  value,
  onChange,
}: PickerProps & {
  value: Person[];
  onChange: (people: Person[]) => void;
}) {
  const anchor = useComboboxAnchor();
  const found = useSearch(search);
  return (
    <Labelled label={label} error={error}>
      {(control) => (
        <Combobox multiple {...found} value={value} onValueChange={onChange}>
          <ComboboxChips ref={anchor}>
            {value.map((person) => (
              <ComboboxChip
                key={person.id}
                value={person}
                removeLabel={`Quitar a ${fullName(person)}`}
              >
                <PersonName person={person} />
              </ComboboxChip>
            ))}
            <ComboboxChipsInput {...control} placeholder={placeholder} />
          </ComboboxChips>
          <PeopleOptions anchor={anchor} isError={found.status === 'error'} />
        </Combobox>
      )}
    </Labelled>
  );
}
