import { Combobox } from '@base-ui/react/combobox';
import { Check, ChevronDown, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { fullName } from '../../format.ts';
import type { Person } from '../person-picker.tsx';
import { inputClasses } from './input.tsx';
import { popupClasses, topLayer } from './popup.ts';
import { ValidationError } from './validation-error.tsx';

/** One option or `null`, or a list with `multiple`. */
type Choice<Multiple extends boolean> = Required<
  Pick<Combobox.Root.Props<Person, Multiple>, 'value' | 'onValueChange'>
>;

/** A field that picks one option, or many with `multiple`, from a search on the server. */
export function SearchPicker<Multiple extends boolean = false>({
  label,
  placeholder,
  multiple,
  value,
  onValueChange,
  options,
  isLoading,
  onSearch,
  error,
}: Choice<Multiple> & {
  label: string;
  placeholder: string;
  multiple?: Multiple;
  /** The result of the last search. */
  options: Person[];
  /** True until `options` belong to the last search: they are hidden until then. */
  isLoading: boolean;
  /** Called when the user stops typing, and with an empty text after a choice. */
  onSearch: (query: string) => void;
  error?: string;
}) {
  const [isWaiting, setIsWaiting] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const id = useId();
  const errorId = `${id}-error`;
  const isSearching = isWaiting || isLoading;
  const chosen: Person[] = Array.isArray(value) ? value : [];
  const input = (
    <Combobox.Input
      id={id}
      placeholder={placeholder}
      aria-invalid={Boolean(error)}
      aria-describedby={error && errorId}
      /** Without a highlighted option, Enter would send the form and drop the typed text. */
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (!e.currentTarget.hasAttribute('aria-activedescendant'))
          e.preventBaseUIHandler();
      }}
      className={`${inputClasses} pr-9`}
    />
  );
  return (
    <div ref={container} className="flex flex-col gap-2">
      <label htmlFor={id}>{label}</label>
      <Combobox.Root<Person, Multiple>
        multiple={multiple}
        value={value}
        onValueChange={onValueChange}
        items={isSearching ? [] : options}
        filter={null}
        itemToStringLabel={fullName}
        itemToStringValue={(person) => person.id}
        isItemEqualToValue={(a, b) => a.id === b.id}
        onInputValueChange={(text, { reason }) => {
          clearTimeout(timer.current);
          setIsWaiting(true);
          timer.current = setTimeout(() => {
            setIsWaiting(false);
            onSearch(reason === 'input-change' ? text : '');
          }, 300);
        }}
      >
        <Combobox.InputGroup className="relative">
          {/** Without `multiple`, the arrow keys of `Chips` fail on the value `null`. */}
          {multiple ? (
            <Combobox.Chips className="flex flex-wrap gap-1">
              {chosen.map((person) => (
                <Combobox.Chip
                  key={person.id}
                  aria-label={fullName(person)}
                  className="flex items-center gap-1 rounded-md bg-accent px-2 outline-none focus:ring-2 focus:ring-blackish-900"
                >
                  {fullName(person)}
                  <Combobox.ChipRemove
                    aria-label={`Quitar ${fullName(person)}`}
                  >
                    <X size={16} />
                  </Combobox.ChipRemove>
                </Combobox.Chip>
              ))}
              {input}
            </Combobox.Chips>
          ) : (
            input
          )}
          <Combobox.Trigger
            aria-label="Mostrar opciones"
            className="absolute right-2 bottom-1"
          >
            <ChevronDown />
          </Combobox.Trigger>
        </Combobox.InputGroup>
        <Combobox.Portal container={container}>
          <Combobox.Positioner align="start" {...topLayer}>
            <Combobox.Popup
              className={`w-(--anchor-width) ${popupClasses}`}
              aria-busy={isSearching}
            >
              <Combobox.Empty>
                <p className="px-3 py-2">
                  {isSearching ? 'Buscando...' : 'Sin resultados'}
                </p>
              </Combobox.Empty>
              <Combobox.List className="max-h-[min(--spacing(60),var(--available-height))] overflow-y-auto overscroll-contain">
                {(person: Person) => (
                  <Combobox.Item
                    key={person.id}
                    value={person}
                    className="flex cursor-pointer items-center justify-between px-3 py-1 data-highlighted:bg-accent-200"
                  >
                    {fullName(person)}
                    <Combobox.ItemIndicator>
                      <Check size={16} />
                    </Combobox.ItemIndicator>
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
      <ValidationError id={errorId} message={error} />
    </div>
  );
}
