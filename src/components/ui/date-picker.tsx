import * as React from 'react';
import {
  DatePicker as DatePickerPrimitive,
  DatePickerContent as DatePickerContentPrimitive,
  DatePickerInput,
  DatePickerTrigger,
  createDatePickerController,
} from '@ui-sdk/react/date-picker';
import { cn } from 'cn';
import { isoDay } from '../../format.ts';
import { CalendarBody } from './calendar.tsx';

/** A day as `yyyy-MM-dd`. "Today" is the day in Argentina. */
const DatePicker = (
  props: React.ComponentProps<typeof DatePickerPrimitive>,
) => <DatePickerPrimitive today={isoDay()} {...props} />;

/** The calendar. The days shrink below 44 px only on a phone of 320 px. */
const DatePickerContent = ({
  className,
  ...props
}: React.ComponentProps<typeof DatePickerContentPrimitive>) => (
  <DatePickerContentPrimitive
    className={cn(
      'max-h-(--available-height) overflow-y-auto rounded-lg border border-input bg-popover p-2 text-popover-foreground shadow-float duration-100 [--cell-radius:var(--radius-md)] [--cell-size:min(--spacing(11),calc((100vw-3rem)/7))] lg:p-3 lg:[--cell-size:--spacing(9)] data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 data-closed:fill-mode-forwards',
      className,
    )}
    {...props}
  >
    <CalendarBody />
  </DatePickerContentPrimitive>
);

export {
  DatePicker,
  DatePickerContent,
  DatePickerInput,
  DatePickerTrigger,
  createDatePickerController,
};
