import { expect, test, type Page } from '@playwright/test';
import type { Student } from '../../src/components/student-actions.tsx';
import { day, fullName, hours, money, moneyText } from '../../src/format.ts';
import { answer, read } from './api.ts';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  failOnPageFailures,
  themes,
} from './checks.ts';

failOnPageFailures();

const desktop = { width: 1440, height: 900 };
const phone = { width: 375, height: 800 };
const listCall = /students\.list/;
const dayMs = 86_400_000;

/** What `read` gives: the dates are still texts. */
type Row = Omit<Student, 'debtSince'> & { debtSince: string | null };

const list = (page: Page): Promise<Row[]> => read(page, 'students.list');
const regionOf = (page: Page) =>
  page.getByRole('region', { name: 'Por cobrar' });
const rowsOf = (page: Page) => regionOf(page).locator('tbody').getByRole('row');
const rowOfId = (page: Page, id: string) =>
  rowsOf(page).filter({ has: page.locator(`a[href="/alumnos/${id}"]`) });
/** The address of the first link of each row. */
const idsOf = (page: Page) =>
  rowsOf(page).evaluateAll((rows) =>
    rows.map((row) => row.querySelector('a')!.getAttribute('href')),
  );
/** Answers the list with `rows`, which hold their dates as texts. */
const answerWith = (page: Page, rows: Row[]) =>
  answer(
    page,
    'students.list',
    rows,
    rows.flatMap((row, i) => (row.debtSince ? [`${i}.debtSince`] : [])),
  );
/** The instant that is `days` whole days from now. */
const daysFromNow = (days: number) => new Date(Date.now() + days * dayMs);

for (const size of [desktop, { width: 320, height: 600 }])
  test(`"Caja" of the bar opens "Por cobrar", at ${size.width} px`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto('/alumnos');
    const area = page.getByRole('link', { name: 'Caja', exact: true });
    await area.click();
    await expect(page).toHaveURL('/caja/por-cobrar');
    await expect(area).toHaveAttribute('aria-current', 'page');
    await expect(
      page.getByRole('link', { name: 'Por cobrar', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
  });

test('the list has the students that owe hours, the oldest debt first', async ({
  page,
}) => {
  const expected = (await list(page))
    .filter((s) => Number(s.debtHours) > 0)
    .toSorted(
      (a, b) => Number(new Date(a.debtSince!)) - Number(new Date(b.debtSince!)),
    )
    .map((s) => `/alumnos/${s.id}`);
  expect(expected.length).toBeGreaterThan(1);
  await page.setViewportSize(desktop);
  await page.goto('/caja/por-cobrar');
  await expect.poll(() => idsOf(page)).toEqual(expected);
});

test('a row shows the given and the coming classes, and the whole debt', async ({
  page,
}) => {
  const [a, b, c, d] = (await list(page)).slice(0, 4) as [Row, Row, Row, Row];
  const rows: Row[] = [
    {
      ...a,
      debtHours: '5.00',
      debtAmount: '10000.00',
      comingDebtHours: '2.00',
      comingDebtAmount: '4000.00',
      debtSince: daysFromNow(-10).toISOString(),
    },
    {
      ...b,
      isActive: false,
      debtHours: '3.00',
      debtAmount: '6000.00',
      comingDebtHours: '0.00',
      comingDebtAmount: '0.00',
      debtSince: daysFromNow(-1).toISOString(),
    },
    {
      ...c,
      debtHours: '2.00',
      debtAmount: '3000.00',
      comingDebtHours: '2.00',
      comingDebtAmount: '3000.00',
      debtSince: daysFromNow(2).toISOString(),
    },
    {
      ...d,
      debtHours: '1.00',
      debtAmount: '0.00',
      comingDebtHours: '0.00',
      comingDebtAmount: '0.00',
      debtSince: daysFromNow(-30).toISOString(),
    },
  ];
  const [ra, rb, rc, rd] = rows as [Row, Row, Row, Row];
  const since = (row: Row) => day(new Date(row.debtSince!));
  await answerWith(page, rows);
  await page.setViewportSize(desktop);
  await page.goto('/caja/por-cobrar');
  /** The oldest debt first. */
  await expect
    .poll(() => idsOf(page))
    .toEqual([rd, ra, rb, rc].map((row) => `/alumnos/${row.id}`));
  const cell = (row: Row, name: string) =>
    rowOfId(page, row.id).getByRole('cell', { name, exact: true });

  await expect(regionOf(page).getByRole('columnheader')).toHaveText([
    'Alumno',
    'Debe desde',
    'Clases dadas',
    'Clases futuras',
    'Deuda completa',
  ]);
  /** Each value is in its own column. */
  const cellsOfA = rowOfId(page, ra.id).getByRole('cell');
  const valuesOfA = [
    `${since(ra)} hace 10 días`,
    `${money(6000)} ${hours(3)}`,
    `${money(4000)} ${hours(2)}`,
    `Debe ${money(10000)}`,
  ];
  await expect(cellsOfA).toHaveCount(valuesOfA.length);
  for (const [i, name] of valuesOfA.entries())
    await expect(cellsOfA.nth(i)).toHaveAccessibleName(name);

  await expect(
    rowOfId(page, rb.id).getByRole('rowheader', {
      name: `${fullName(rb)} Inactivo`,
      exact: true,
    }),
  ).toBeVisible();
  await expect(cell(rb, `${since(rb)} hace 1 día`)).toBeVisible();
  await expect(cell(rb, 'nada')).toBeVisible();

  await expect(cell(rc, `${since(rc)} clase futura`)).toBeVisible();
  await expect(cell(rc, 'nada')).toBeVisible();
  await expect(cell(rc, `${money(3000)} ${hours(2)}`)).toBeVisible();

  await expect(cell(rd, `${money(0)} ${hours(1)}`)).toBeVisible();
  await expect(cell(rd, `Debe ${money(0)}`)).toBeVisible();

  await page.setViewportSize(phone);
  const card = (row: Row) => rowOfId(page, row.id);
  /** `sr-only` also counts as visible, but its box is 1 px wide. */
  const word = card(ra).getByText('Debe', { exact: true });
  await expect(word).toBeVisible();
  expect((await word.boundingBox())!.width).toBeGreaterThan(10);
  await expect(card(ra).getByText('Desde', { exact: true })).toBeVisible();
  await expect(card(ra).getByText('hace 10 días')).toBeVisible();
  await expect(
    card(ra).getByText(`incluye ${moneyText(4000)} de clases futuras`),
  ).toBeVisible();
  await expect(card(rc).getByText('todo de clases futuras')).toBeVisible();
});

test('the list shows its loading, its error and its empty state', async ({
  page,
}) => {
  await page.setViewportSize(desktop);
  const region = regionOf(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(listCall, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/caja/por-cobrar');
  await expect(region.getByText('Cargando')).toHaveCount(1);
  release();
  await expect(rowsOf(page).first()).toBeVisible();
  await page.unroute(listCall);

  await page.route(listCall, (route) => route.abort());
  await page.goto('/caja/por-cobrar');
  await expect(region.getByRole('alert')).toHaveText(
    'Algo salió mal. Probá de nuevo.',
  );
  await page.unroute(listCall);
  await region.getByRole('button', { name: 'Reintentar' }).click();
  await expect(rowsOf(page).first()).toBeVisible();
  await expect(region.getByRole('alert')).toHaveCount(0);
  await expect(region).toBeFocused();
});

test('a refresh that fails keeps the old rows under the error', async ({
  page,
}) => {
  await page.setViewportSize(desktop);
  await page.goto('/caja/por-cobrar');
  await expect(rowsOf(page).first()).toBeVisible();
  const count = await rowsOf(page).count();
  await page.route(listCall, (route) => route.abort());
  await page.evaluate(() =>
    window.dispatchEvent(new Event('visibilitychange')),
  );
  await expect(regionOf(page).getByRole('alert')).toHaveText(
    'Algo salió mal. Probá de nuevo.',
  );
  await expect(rowsOf(page)).toHaveCount(count);
});

test('a list with no debt says so', async ({ page }) => {
  const [student] = await list(page);
  await answerWith(page, [
    {
      ...student!,
      debtHours: '0.00',
      debtAmount: '0.00',
      comingDebtHours: '0.00',
      comingDebtAmount: '0.00',
      debtSince: null,
    },
  ]);
  await page.goto('/caja/por-cobrar');
  await expect(regionOf(page).getByText('Nadie debe nada.')).toBeVisible();
  await expect(rowsOf(page)).toHaveCount(0);
});

for (const colorScheme of themes)
  test(`the list passes axe and fits 1440, 1024 and 320 px with a long name, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const students = await list(page);
    const debtor = students.find((s) => Number(s.debtHours) > 0)!;
    const long = {
      ...debtor,
      id: crypto.randomUUID(),
      lastName: `Larga${'x'.repeat(50)}`,
    };
    await answerWith(page, [...students, long]);
    for (const width of [1440, 1024, 320]) {
      await page.setViewportSize({ width, height: 700 });
      await page.goto('/caja/por-cobrar');
      await expect(rowOfId(page, long.id)).toBeVisible();
      await expectAccessible(page, 'main');
      await expectNoSidewaysScroll(page);
    }
  });
