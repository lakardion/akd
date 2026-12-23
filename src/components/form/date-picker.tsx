import { Popover } from '@base-ui/react/popover';
import { format } from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import { es } from 'react-day-picker/locale/es';
import { inputClasses } from './input.tsx';
import { popupClasses, topLayer } from './popup.ts';
import { ValidationError } from './validation-error.tsx';

const navButton = 'rounded-md p-1 hover:bg-accent-200';

const calendarClasses = {
  months: 'relative',
  nav: 'absolute inset-x-0 flex justify-between',
  button_previous: navButton,
  button_next: navButton,
  month_caption: 'flex h-8 items-center justify-center font-medium',
  weekday: 'size-9 text-xs font-normal text-blackish-500',
  day: 'p-0 text-center',
  day_button: 'size-9 rounded-md hover:bg-accent-200',
  today: 'font-bold text-primary',
  outside: 'text-blackish-300',
  selected: '*:bg-primary-800 *:text-white *:hover:bg-primary-400',
};

/** Gives the local midnight of the chosen day. */
export function DatePicker({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value?: Date;
  onChange: (day: Date) => void;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div ref={container} className="flex flex-col gap-2">
      <label id={`${id}-label`} htmlFor={id}>
        {label}
      </label>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger
          id={id}
          aria-labelledby={`${id}-label ${id}`}
          aria-invalid={Boolean(error)}
          aria-describedby={error && errorId}
          className={`flex items-center justify-between ${inputClasses}`}
        >
          {value ? format(value, 'dd/MM/yyyy') : 'Elegir fecha'}
          <CalendarDays size={18} />
        </Popover.Trigger>
        <Popover.Portal container={container}>
          <Popover.Positioner align="start" {...topLayer}>
            <Popover.Popup
              aria-label={label}
              initialFocus={false}
              className={`p-2 ${popupClasses}`}
            >
              <DayPicker
                mode="single"
                required
                autoFocus
                showOutsideDays
                locale={es}
                defaultMonth={value}
                selected={value}
                onSelect={(day) => {
                  onChange(day);
                  setOpen(false);
                }}
                classNames={calendarClasses}
                components={{
                  Chevron: ({ orientation }) =>
                    orientation === 'left' ? <ChevronLeft /> : <ChevronRight />,
                }}
              />
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
      <ValidationError id={errorId} message={error} />
    </div>
  );
}
