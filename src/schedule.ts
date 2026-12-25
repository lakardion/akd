import { classEnd, instant, isoDay, monthName } from './format.ts';

/** Moves a `yyyy-MM-dd` by days. */
export const addDays = (day: string, by: number) =>
  new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);

/** The Monday of the week of a `yyyy-MM-dd`. */
export const mondayOf = (day: string) =>
  addDays(day, -((new Date(day).getUTCDay() + 6) % 7));

/** The hours of a class on its first day, from the start of that day. A class past midnight stops at 24, and the end is rounded to the minute. */
export const spanOf = ({ date, hours }: { date: Date; hours: string }) => {
  const midnight = instant(isoDay(date)).getTime();
  return {
    from: (date.getTime() - midnight) / 3_600_000,
    to: Math.min(24, (classEnd(date, hours).getTime() - midnight) / 3_600_000),
  };
};

/** The hours of the day to show: 8 to 22, wider for a class outside them. */
export const axisOf = (rows: { date: Date; hours: string }[]) => {
  const spans = rows.map(spanOf);
  return {
    from: Math.min(8, ...spans.map((span) => Math.floor(span.from))),
    to: Math.max(22, ...spans.map((span) => Math.ceil(span.to))),
  };
};

/** Gives each box, in the order of its start, the first height where it touches no other box that shares its hours. */
export const stack = (
  boxes: { from: number; to: number; height: number }[],
  gap: number,
) => {
  const placed: { from: number; to: number; top: number; end: number }[] = [];
  for (const { from, to, height } of boxes) {
    const near = placed
      .filter((other) => other.from < to && from < other.to)
      .sort((a, b) => a.top - b.top);
    let top = 0;
    for (const other of near)
      if (top + height + gap > other.top) top = Math.max(top, other.end);
    placed.push({ from, to, top, end: top + height + gap });
  }
  return placed;
};

/** `21 al 27 de diciembre`, or `28 de diciembre al 3 de enero 2027` over two months. */
export const weekText = (monday: string) => {
  const sunday = addDays(monday, 6);
  const [from, to] = [monday, sunday].map((day) => monthName(day.slice(0, 7)));
  const first = Number(monday.slice(8));
  return `${from === to ? first : `${first} de ${from}`} al ${Number(sunday.slice(8))} de ${to}`;
};

/** The classes, hours and debt of a week. With a student it counts only the debt of that student, because a class keeps all its students. */
export const weekTotals = (
  rows: {
    hours: string;
    students: { id: string; debtHours: string; debtAmount: string }[];
  }[],
  studentId?: string,
) => {
  const owed = rows
    .flatMap((row) => row.students)
    .filter(
      (s) => Number(s.debtHours) > 0 && (!studentId || s.id === studentId),
    );
  return {
    classes: rows.length,
    hours: rows.reduce((sum, row) => sum + Number(row.hours), 0),
    debt: owed.reduce((sum, s) => sum + Number(s.debtAmount), 0),
    hasDebt: owed.length > 0,
  };
};
