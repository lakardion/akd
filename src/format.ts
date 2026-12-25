/** Formats money, hours, dates and names. */

const zone = 'America/Argentina/Buenos_Aires';
const nbsp = '\u00a0';

const decimals = (min: number) =>
  /* @__PURE__ */ new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: min,
    maximumFractionDigits: 2,
  });
const full = /* @__PURE__ */ decimals(2);
const short = /* @__PURE__ */ decimals(0);
/** Drops the cents after the rounding, so 1000.9999999999999 is `1.001`. */
const sentence = /* @__PURE__ */ new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  trailingZeroDisplay: 'stripIfInteger',
});
const clock = /* @__PURE__ */ new Intl.DateTimeFormat('es-AR', {
  timeZone: zone,
  hourCycle: 'h23',
  weekday: 'short',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const monthLong = /* @__PURE__ */ new Intl.DateTimeFormat('es-AR', {
  timeZone: zone,
  month: 'long',
});
const weekdayLong = /* @__PURE__ */ new Intl.DateTimeFormat('es-AR', {
  timeZone: zone,
  weekday: 'long',
});

type Amount = string | number;
const parts = (date: Date) =>
  Object.fromEntries(clock.formatToParts(date).map((p) => [p.type, p.value]));

/** `$ 475.000,00`, for columns and totals. */
export const money = (value: Amount) => `$${nbsp}${full.format(Number(value))}`;
/** `$ 475.000`, and `$ 108.600,50` with cents, for sentences. */
export const moneyText = (value: Amount) =>
  `$${nbsp}${sentence.format(Number(value))}`;
/** `38,00 h`, for columns and totals. */
export const hours = (value: Amount) => `${full.format(Number(value))}${nbsp}h`;
/** `38 h` and `1,5 h`, for sentences. */
export const hoursText = (value: Amount) =>
  `${short.format(Number(value))}${nbsp}h`;

/** The year to show, or nothing when it is this year in Argentina. */
const otherYear = (year: string) => (isoDay().startsWith(year) ? '' : year);

/** The day in Argentina as `yyyy-MM-dd`. */
export const isoDay = (date = new Date()) => {
  const p = parts(date);
  return `${p.year}-${p.month}-${p.day}`;
};
export const thisMonth = () => isoDay().slice(0, 7);
/** The instant of a day and a time in Argentina. */
export const instant = (day: string, time = '00:00') =>
  new Date(`${day}T${time}:00-03:00`);

/** `jue 24/12`, with the year when it is not this year in Argentina. */
export const day = (date: Date) => {
  const p = parts(date);
  const year = otherYear(p.year!);
  return `${p.weekday}${nbsp}${p.day}/${p.month}${year && `/${year}`}`;
};

/** `Hoy`, `Ayer` or `Mañana` for the day of `date` in Argentina, else nothing. */
export const nearDay = (date: Date) => {
  const at = isoDay(date);
  const now = Date.now();
  return (
    [
      [0, 'Hoy'],
      [-86_400_000, 'Ayer'],
      [86_400_000, 'Mañana'],
    ] as const
  ).find(([shift]) => isoDay(new Date(now + shift)) === at)?.[1];
};

/** `hace 56 días` for a day before today in Argentina, `clase futura` for a later instant, else nothing. */
export const ageText = (date: Date) => {
  if (date > new Date()) return 'clase futura';
  const days = (Date.parse(isoDay()) - Date.parse(isoDay(date))) / 86_400_000;
  return days === 0
    ? undefined
    : days === 1
      ? 'hace 1 día'
      : `hace ${days} días`;
};

/** `08:00`, in Argentine time. */
export const time = (date: Date) => {
  const p = parts(date);
  return `${p.hour}:${p.minute}`;
};
/** The end of a class, rounded to the minute. */
export const classEnd = (date: Date, length: Amount) =>
  new Date(date.getTime() + Math.round(Number(length) * 60) * 60_000);

/** `08:00 a 09:30`. The end is rounded to the minute. */
export const times = (date: Date, length: Amount) =>
  `${time(date)}${nbsp}a${nbsp}${time(classEnd(date, length))}`;

/** Where a class is now: `Dada` after its end, `Por dar` before its start. */
export const classState = (date: Date, length: Amount) => {
  const now = new Date();
  return classEnd(date, length) <= now
    ? 'Dada'
    : date > now
      ? 'Por dar'
      : 'En curso';
};

/** How much of a class is over, from 0 to 1. */
export const classProgress = (date: Date, length: Amount) => {
  const start = date.getTime();
  const over = Date.now() - start;
  return Math.min(
    1,
    Math.max(0, over / (classEnd(date, length).getTime() - start)),
  );
};

/** `diciembre`, with the year when it is not this year in Argentina. */
export const monthName = (month: string) => {
  const date = instant(`${month}-15`);
  const name = monthLong.format(date);
  return `${name} ${otherYear(parts(date).year!)}`.trim();
};
/** `jueves`, in Argentine time. */
export const weekdayName = (date: Date) => weekdayLong.format(date);
/** `jueves 5 de marzo`, for a `yyyy-MM-dd`. */
export const dayText = (date: string) =>
  `${weekdayName(instant(date))} ${Number(date.slice(8))} de ${monthName(date.slice(0, 7))}`;
/** `08:30`, for an hour of the day such as 8.5. */
export const hourText = (hour: number) =>
  `${String(Math.floor(hour)).padStart(2, '0')}:${hour % 1 ? '30' : '00'}`;
/** Moves a `yyyy-MM` by months, over the end of a year too. */
export const addMonths = (month: string, by: number) => {
  const [year, index] = month.split('-').map(Number);
  return new Date(Date.UTC(year!, index! - 1 + by, 15))
    .toISOString()
    .slice(0, 7);
};

/** `Apellido Nombre`. */
export const fullName = (person: { name: string; lastName: string }) =>
  `${person.lastName} ${person.name}`;

/** `1 clase` or `3 clases`. */
export const classesText = (count: number) =>
  count === 1 ? '1 clase' : `${count} clases`;

/** `1 alumno` or `3 alumnos`. */
export const studentsText = (count: number) =>
  count === 1 ? '1 alumno' : `${count} alumnos`;

/** `1 profesor` or `3 profesores`. */
export const teachersText = (count: number) =>
  count === 1 ? '1 profesor' : `${count} profesores`;

/** How a payment was made. */
export const methodLabels = { CASH: 'Efectivo', TRANSFER: 'Transferencia' };
export type Method = keyof typeof methodLabels;

/** The words of a text in lowercase and with no accents. */
export const words = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .split(/\s+/);
/** True when every word of the query is in the text. An empty query matches. */
export const matches = (text: string, query: string) => {
  const plain = words(text).join(' ');
  return words(query).every((word) => plain.includes(word));
};
