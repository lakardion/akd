import { ChevronLeft, ChevronRight } from 'lucide-react';
import { day as dayText, instant, isoDay } from '../format.ts';
import { addDays, mondayOf, weekText } from '../schedule.ts';
import { Button } from './ui/button.tsx';

/** Moves the chosen day by a week. The schedule shows the week of `day`, or this week with none. The list ends at `day`, or has every class with none. */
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
  return (
    <div
      role="group"
      aria-label={isWeek ? 'Semana' : 'Fecha'}
      className="flex flex-wrap items-center gap-1"
    >
      <Button
        variant="outline"
        size="icon"
        aria-label={isWeek ? 'Semana anterior' : 'Una semana antes'}
        onClick={() => step(-7)}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <span
        aria-live="polite"
        className="px-1 text-center font-bold max-lg:grow lg:min-w-64"
      >
        {isWeek
          ? weekText(mondayOf(shown))
          : day
            ? `Hasta el ${dayText(instant(day))}`
            : 'Todas las clases'}
      </span>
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
