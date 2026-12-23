import { addMonths, format, parse } from 'date-fns';
import { es } from 'date-fns/locale/es';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from './button.tsx';

/** The value is `yyyy-MM`, as the API takes it. */
export function MonthPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (month: string) => void;
}) {
  const month = parse(value, 'yyyy-MM', new Date(0));
  const move = (months: number) =>
    onChange(format(addMonths(month, months), 'yyyy-MM'));
  return (
    <div role="group" aria-label="Mes" className="flex items-center gap-2">
      <IconButton label="Mes anterior" onClick={() => move(-1)}>
        <ChevronLeft />
      </IconButton>
      <span aria-live="polite" className="w-40 text-center">
        {format(month, 'LLLL yyyy', { locale: es })}
      </span>
      <IconButton label="Mes siguiente" onClick={() => move(1)}>
        <ChevronRight />
      </IconButton>
    </div>
  );
}
