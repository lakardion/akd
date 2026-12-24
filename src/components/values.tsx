import type { ReactNode } from 'react';
import { day, hours, hoursText, isoDay, money, moneyText } from '../format.ts';

type AmountProps = {
  /** With no value it shows a dash, for a total that still loads. */
  value?: string | number;
  /** The short form, for a sentence or a button. */
  short?: boolean;
};

export const Money = ({ value, short }: AmountProps) => (
  <span className="whitespace-nowrap">
    {value === undefined ? '—' : (short ? moneyText : money)(value)}
  </span>
);

export const Hours = ({ value, short }: AmountProps) => (
  <span className="whitespace-nowrap">
    {value === undefined ? '—' : (short ? hoursText : hours)(value)}
  </span>
);

export const DateText = ({ date }: { date: Date }) => (
  <time dateTime={isoDay(date)} className="whitespace-nowrap">
    {day(date)}
  </time>
);

export const PersonName = ({
  person,
}: {
  person: { name: string; lastName: string };
}) => (
  <span className="[overflow-wrap:anywhere]">
    <b className="font-bold">{person.lastName}</b> {person.name}
  </span>
);

/** The yellow highlighter. It is only for what a student owes. */
export const DebtMark = ({
  children,
  hideWord,
}: {
  children?: ReactNode;
  /** Only when a label next to it says that this is a debt. */
  hideWord?: boolean;
}) => (
  <span className="inline-block bg-debt px-1.5 font-bold whitespace-nowrap text-debt-foreground">
    <span className={hideWord ? 'sr-only' : undefined}>Debe </span>
    {children}
  </span>
);

/** A bar for hours, on a scale where `max` hours are 88 px. It only decorates: the hours are in the text next to it. */
export const HourBar = ({
  value,
  max,
  isDebt,
}: {
  value: string | number;
  max: number;
  isDebt?: boolean;
}) => (
  <span
    aria-hidden
    data-slot="hour-bar"
    className={`hidden h-3.5 xl:block ${isDebt ? 'border border-debt-edge bg-debt-bar' : 'bg-bar'}`}
    style={{ width: (Number(value) / max) * 88 }}
  />
);
