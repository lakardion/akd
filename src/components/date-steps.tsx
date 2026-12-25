import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { day as dayText, instant, isoDay } from '../format.ts';
import { addDays, mondayOf, weekText } from '../schedule.ts';
import { firstDay, lastDay } from './fields.tsx';
import { Button } from './ui/button.tsx';
import {
  DatePicker,
  DatePickerContent,
  DatePickerTrigger,
} from './ui/date-picker.tsx';

/** Moves the chosen day by a week, or jumps to a date from the calendar. The schedule shows the week of `day`, or this week with none. The list ends at `day`, or has every class with none. */
export function DateSteps({
  day,
  isWeek,
  onChange,
  onAll,
}: {
  day?: string;
  isWeek: boolean;
  onChange: (day: string | undefined) => void;
  onAll: () => void;
}) {
  const today = isoDay();
  const shown = day ?? today;
  const step = (by: number) => {
    const next = addDays(shown, by);
    if (!isWeek) return onChange(next);
    const monday = mondayOf(next);
    onChange(monday === mondayOf(today) ? undefined : monday);
  };
  const text = isWeek
    ? weekText(mondayOf(shown))
    : day
      ? `Hasta el ${dayText(instant(day))}`
      : 'Todas las clases';
  return (
    <div
      role="group"
      aria-label={isWeek ? 'Semana' : 'Fecha'}
      className="flex flex-wrap items-center gap-1 max-lg:w-full"
    >
      <Button
        variant="outline"
        size="icon"
        aria-label={isWeek ? 'Semana anterior' : 'Una semana antes'}
        onClick={() => step(-7)}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <span aria-live="polite" className="sr-only">
        {text}
      </span>
      <DatePicker
        locale="es"
        className="max-lg:flex max-lg:min-w-0 max-lg:grow max-lg:basis-28"
        min={firstDay}
        max={lastDay}
        value={isWeek ? shown : (day ?? null)}
        onValueChange={(next) =>
          typeof next === 'string' &&
          onChange(isWeek && next === today ? undefined : next)
        }
      >
        <DatePickerTrigger
          aria-label={`${text}. Ir a una fecha`}
          render={<Button variant="ghost" />}
          className="min-w-0 shrink gap-1.5 px-2 font-bold max-lg:h-auto max-lg:min-h-11 max-lg:grow max-lg:basis-28 max-lg:whitespace-normal lg:min-w-72"
        >
          <CalendarDays aria-hidden className="max-lg:hidden" />
          {text}
          <ChevronDown aria-hidden />
        </DatePickerTrigger>
        <DatePickerContent aria-label="Ir a una fecha" />
      </DatePicker>
      <Button
        variant="outline"
        size="icon"
        aria-label={isWeek ? 'Semana siguiente' : 'Una semana después'}
        onClick={() => step(7)}
      >
        <ChevronRight aria-hidden />
      </Button>
      <Button
        variant="outline"
        disabled={isWeek ? shown === today : day === today}
        focusableWhenDisabled
        onClick={() => onChange(isWeek ? undefined : today)}
      >
        Hoy
      </Button>
      {!isWeek && day && (
        <Button variant="link" onClick={onAll}>
          Ver todas
        </Button>
      )}
    </div>
  );
}
