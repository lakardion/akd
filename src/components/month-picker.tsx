import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addMonths, monthName, thisMonth } from '../format.ts';
import { Button } from './ui/button.tsx';

/** The value is `yyyy-MM`, as the API takes it. */
export const MonthPicker = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (month: string) => void;
}) => (
  <div
    role="group"
    aria-label="Mes"
    className="flex flex-wrap items-center gap-1"
  >
    <Button
      variant="outline"
      size="icon"
      aria-label="Mes anterior"
      onClick={() => onChange(addMonths(value, -1))}
    >
      <ChevronLeft aria-hidden />
    </Button>
    <span
      role="status"
      className="min-w-36 text-center text-lg font-bold first-letter:uppercase"
    >
      {monthName(value)}
    </span>
    <Button
      variant="outline"
      size="icon"
      aria-label="Mes siguiente"
      onClick={() => onChange(addMonths(value, 1))}
    >
      <ChevronRight aria-hidden />
    </Button>
    {value !== thisMonth() && (
      <Button
        variant="link"
        onClick={(event) => {
          /** This button goes away, so the focus moves first. */
          event.currentTarget.parentElement
            ?.querySelector('button')
            ?.focus({ preventScroll: true });
          onChange(thisMonth());
        }}
      >
        Este mes
      </Button>
    )}
  </div>
);
