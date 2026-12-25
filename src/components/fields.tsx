import { parseDate } from '@ui-sdk/react/date';
import { CalendarDays } from 'lucide-react';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { isoDay, methodLabels, type Method } from '../format.ts';
import { ErrorText } from './states.tsx';
import {
  DatePicker,
  DatePickerContent,
  DatePickerInput,
  DatePickerTrigger,
  createDatePickerController,
} from './ui/date-picker.tsx';
import { Field, FieldLabel, FieldTitle } from './ui/field.tsx';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
} from './ui/input-group.tsx';
import { Input } from './ui/input.tsx';
import { NativeSelect } from './ui/native-select.tsx';
import {
  SegmentedControl,
  SegmentedControlItem,
} from './ui/segmented-control.tsx';

export type FieldProps = {
  /** Write "(opcional)" in it when the field can stay empty. */
  label: string;
  error?: string;
};

/**
 * A label over its control, with the error under it. The control takes the
 * props that the children get.
 */
export function Labelled({
  label,
  error,
  children,
}: FieldProps & {
  children: (control: {
    id: string;
    'aria-invalid': boolean;
    'aria-describedby'?: string;
  }) => ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children({
        id,
        'aria-invalid': Boolean(error),
        'aria-describedby': error && errorId,
      })}
      <ErrorText id={errorId}>{error}</ErrorText>
    </Field>
  );
}

export const TextField = ({
  label,
  error,
  ...props
}: ComponentProps<typeof Input> & FieldProps) => (
  <Labelled label={label} error={error}>
    {(control) => <Input autoComplete="off" {...props} {...control} />}
  </Labelled>
);

/** A native list for a short choice. The children are the options. */
export const ListField = ({
  label,
  error,
  ...props
}: ComponentProps<typeof NativeSelect> & FieldProps) => (
  <Labelled label={label} error={error}>
    {(control) => <NativeSelect className="w-full" {...props} {...control} />}
  </Labelled>
);

/** A year outside these is a typing error, such as 24/12/202. */
export const firstDay = '2000-01-01';
export const lastDay = '2099-12-31';

/**
 * A day as `yyyy-MM-dd`, typed or picked. An empty text is no day. The parent
 * has no day while somebody types, so that a form knows of the change.
 */
export function DayField({
  label,
  error,
  value,
  onChange,
}: FieldProps & { value: string; onChange: (day: string) => void }) {
  /** What the picker shows. It drops the typed text when this changes. */
  const [shown, setShown] = useState(value);
  const [sent, setSent] = useState(value);
  const [isTyping, setIsTyping] = useState(false);
  const [wrong, setWrong] = useState('');
  const [picker] = useState(createDatePickerController);
  const send = (day: string) => {
    setSent(day);
    onChange(day);
  };
  /** The parent chose another day. */
  if (value !== sent) {
    setSent(value);
    setShown(value);
    setIsTyping(false);
    setWrong('');
  }
  const choose = (day: string, wrongText = '') => {
    setIsTyping(false);
    setShown(day);
    setWrong(wrongText);
    send(day);
  };
  const readText = (text: string) => {
    if (!isTyping) return;
    const day = parseDate(text, 'es', { referenceDate: isoDay() }) ?? '';
    if (day >= firstDay && day <= lastDay) choose(day);
    else {
      /** Without this, the picker shows the wrong text again after a pick. */
      picker.clear();
      choose('', text.trim());
    }
  };
  return (
    <Labelled
      label={label}
      error={
        wrong
          ? `«${wrong}» no es una fecha. Escribila como 24/12/2026.`
          : isTyping
            ? undefined
            : error
      }
    >
      {(control) => (
        <DatePicker
          locale="es"
          controller={picker}
          min={firstDay}
          max={lastDay}
          value={shown || null}
          onValueChange={(day) => choose(typeof day === 'string' ? day : '')}
        >
          <InputGroup>
            <DatePickerInput
              {...control}
              data-slot="input-group-control"
              placeholder="dd/mm/aaaa"
              onInput={() => {
                setIsTyping(true);
                setWrong('');
                send('');
              }}
              onBlur={(event) => readText(event.currentTarget.value)}
              /** Enter sends the form with no blur. */
              onKeyDown={(event) => {
                if (event.key === 'Enter') readText(event.currentTarget.value);
              }}
              className="h-full w-full min-w-0 flex-1 bg-transparent px-2.5 text-base outline-none placeholder:text-muted-foreground"
            />
            <InputGroupAddon align="inline-end">
              <DatePickerTrigger
                aria-label="Abrir calendario"
                render={<InputGroupButton size="icon-sm" />}
              >
                <CalendarDays aria-hidden />
              </DatePickerTrigger>
            </InputGroupAddon>
          </InputGroup>
          <DatePickerContent aria-label={label} />
        </DatePicker>
      )}
    </Labelled>
  );
}

/** How a payment was made. One is always chosen, so it has no error. */
export function MethodField({
  value,
  onChange,
}: {
  value: Method;
  onChange: (method: Method) => void;
}) {
  const id = useId();
  return (
    <Field>
      <FieldTitle id={id}>Medio de pago</FieldTitle>
      <SegmentedControl
        aria-labelledby={id}
        value={value}
        onValueChange={(method) => method && onChange(method as Method)}
      >
        {Object.entries(methodLabels).map(([method, label]) => (
          <SegmentedControlItem key={method} value={method}>
            {label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </Field>
  );
}
