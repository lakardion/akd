import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  day,
  fullName,
  hoursText,
  instant,
  isoDay,
  methodLabels,
  money,
  monthName,
  thisMonth,
} from '../../src/format.ts';
import { answer, makeStudent, post, read } from './api.ts';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  failOnPageFailures,
  themes,
} from './checks.ts';

failOnPageFailures();

const desktop = { width: 1440, height: 900 };
const phone = { width: 375, height: 800 };
const listCall = /analytics\.movements/;
const dayMs = 86_400_000;

/** A row of the answer, with its date still a text. */
type Row = {
  type: 'in' | 'out';
  id: string;
  date: string;
  value: string;
  paymentMethod: 'CASH' | 'TRANSFER';
  personId: string;
  name: string;
  lastName: string;
  hours?: string;
  isDebtPayment?: boolean;
  classCount?: number;
};

const regionOf = (page: Page) =>
  page.getByRole('region', { name: 'Movimientos' });
const rowsOf = (page: Page) => regionOf(page).locator('tbody').getByRole('row');
/** The address of the link of each row. */
const hrefsOf = (page: Page) =>
  rowsOf(page).evaluateAll((rows) =>
    rows.map((row) => row.querySelector('a')!.getAttribute('href')),
  );
const makeIn = (extra: Partial<Row> & Pick<Row, 'date' | 'lastName'>): Row => ({
  type: 'in',
  id: crypto.randomUUID(),
  value: '1000.00',
  paymentMethod: 'CASH',
  personId: crypto.randomUUID(),
  name: 'Karen',
  hours: '2.00',
  isDebtPayment: false,
  ...extra,
});
const makeOut = (
  extra: Partial<Row> & Pick<Row, 'date' | 'lastName'>,
): Row => ({
  type: 'out',
  id: crypto.randomUUID(),
  value: '3000.00',
  paymentMethod: 'TRANSFER',
  personId: crypto.randomUUID(),
  name: 'Clara',
  classCount: 1,
  ...extra,
});
const hrefOf = (row: Row) =>
  `/${row.type === 'in' ? 'alumnos' : 'profesores'}/${row.personId}`;
const rowOf = (page: Page, row: Row) =>
  rowsOf(page).filter({ has: page.locator(`a[href="${hrefOf(row)}"]`) });
/** Answers the call with `rows`. */
const answerWith = (page: Page, rows: Row[]) =>
  answer(
    page,
    'analytics.movements',
    rows,
    rows.map((_, i) => `${i}.date`),
  );
const daysAgo = (days: number) =>
  new Date(Date.now() - days * dayMs).toISOString();

test('the tab opens Movimientos next to Por pagar', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.goto('/caja/por-pagar');
  const tab = page.getByRole('link', { name: 'Movimientos', exact: true });
  await expect(tab).not.toHaveAttribute('aria-current');
  await tab.click();
  await expect(page).toHaveURL('/caja/movimientos');
  await expect(tab).toHaveAttribute('aria-current', 'page');
  await expect(regionOf(page)).toBeVisible();
});

test('the list has each payment of this month', async ({ page }) => {
  const student = await makeStudent(page);
  const rates = await read(page, 'rates.hourRates', { type: 'STUDENT' });
  const rate = rates.find((row: { rate: string }) => Number(row.rate) > 0);
  const created = await post(
    page,
    'payments.create',
    {
      studentId: student.id,
      date: new Date().toISOString(),
      paymentMethod: 'CASH',
      purchase: { hourRateId: rate.id, hours: '1' },
    },
    ['date'],
  );
  const { id } = (await created.json()).result.data.json;
  try {
    const all = await read(page, 'analytics.movements', {
      month: thisMonth(),
    });
    await page.setViewportSize(desktop);
    await page.goto('/caja/movimientos');
    await expect(rowsOf(page)).toHaveCount(all.length);
    await expect(
      rowsOf(page).locator(`a[href="/alumnos/${student.id}"]`),
    ).toHaveCount(1);
  } finally {
    await post(page, 'payments.undo', { id });
  }
});

test('the newest day is first, and in a day the cobros come before the pagos', async ({
  page,
}) => {
  const older = makeIn({ date: daysAgo(3), lastName: 'Antigua' });
  /** At 22:00 in Argentina it is already the next day in UTC. */
  const pago = makeOut({
    date: instant(isoDay(), '22:00').toISOString(),
    lastName: 'Tarde',
  });
  const cobro = makeIn({
    date: instant(isoDay(), '09:00').toISOString(),
    lastName: 'Temprano',
  });
  await answerWith(page, [older, pago, cobro]);
  await page.setViewportSize(desktop);
  await page.goto('/caja/movimientos');
  await expect
    .poll(() => hrefsOf(page))
    .toEqual([cobro, pago, older].map(hrefOf));
  await expect(regionOf(page).locator('tbody')).toHaveCount(2);
  const weightOf = (row: Row) =>
    rowOf(page, row)
      .locator('td')
      .first()
      .evaluate((el) => getComputedStyle(el).fontWeight);
  expect(await weightOf(cobro)).toBe('600');
  expect(await weightOf(pago)).toBe('400');
});

test('a row shows the person, the concept, the method and the amount', async ({
  page,
}) => {
  const at = instant(isoDay(), '10:00');
  const debt = makeIn({
    date: at.toISOString(),
    lastName: 'Deudora',
    hours: '12.00',
    isDebtPayment: true,
    value: '12000.00',
  });
  const favor = makeIn({
    date: at.toISOString(),
    lastName: 'Adelantada',
    hours: '8.00',
    paymentMethod: 'TRANSFER',
    value: '8000.00',
  });
  const out = makeOut({
    date: at.toISOString(),
    lastName: 'Docente',
    classCount: 1,
    value: '3000.00',
  });
  await answerWith(page, [debt, favor, out]);
  await page.setViewportSize(desktop);
  await page.goto('/caja/movimientos');
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(regionOf(page).getByRole('columnheader')).toHaveText([
    'Fecha',
    'Persona',
    'Concepto',
    'Medio',
    'Cobro',
    'Pago',
  ]);
  const date = day(at);
  const expected = [
    [debt, `Deuda de ${hoursText(12)}`, money(12000), ''],
    [favor, `${hoursText(8)} a favor`, money(8000), ''],
    [out, '1 clase', '', money(3000)],
  ] as const;
  for (const [row, concept, cobro, pago] of expected) {
    const line = rowOf(page, row);
    await expect(line.getByRole('rowheader')).toHaveAccessibleName(
      fullName(row),
    );
    const cells = line.getByRole('cell');
    await expect(cells).toHaveCount(5);
    const names = [date, concept, methodLabels[row.paymentMethod], cobro, pago];
    for (const [i, name] of names.entries())
      await expect(cells.nth(i)).toHaveAccessibleName(name);
  }

  const cellOf = (row: Row, i: number) => rowOf(page, row).locator('td').nth(i);
  const sizeOf = (cell: Locator) =>
    cell.evaluate((el) => getComputedStyle(el).fontSize);
  /** On a wide screen the method has the size of the other cells. */
  expect(await sizeOf(cellOf(debt, 2).locator('span'))).toBe(
    await sizeOf(cellOf(debt, 1)),
  );

  await page.setViewportSize(phone);
  await expect(cellOf(debt, 1)).toHaveText(
    `Cobro ${date} · Deuda de ${hoursText(12)} · Efectivo`,
  );
  await expect(rowOf(page, debt).getByText(money(12000))).toBeVisible();
  await expect(cellOf(debt, 0)).toBeHidden();
  await expect(cellOf(debt, 2)).toBeHidden();
  await expect(cellOf(out, 1)).toHaveText(
    `Pago ${date} · 1 clase · Transferencia`,
  );
  const amount = rowOf(page, out).getByText(money(3000));
  await expect(amount).toBeVisible();
  const amountBox = (await amount.boundingBox())!;
  const conceptBox = (await cellOf(out, 1).boundingBox())!;
  expect(amountBox.y).toBeLessThan(conceptBox.y);
});

test('the view shows its loading, its error and its empty state', async ({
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
  await page.goto('/caja/movimientos');
  await expect(region.getByText('Cargando')).toHaveCount(1);
  release();
  await expect(region.getByText('Cargando')).toHaveCount(0);
  await page.unroute(listCall);

  await page.route(listCall, (route) => route.abort());
  await page.goto('/caja/movimientos');
  await expect(region.getByRole('alert')).toHaveText(
    'Algo salió mal. Probá de nuevo.',
  );
  await page.unroute(listCall);
  await answerWith(page, [
    makeIn({ date: new Date().toISOString(), lastName: 'Vuelta' }),
  ]);
  await region.getByRole('button', { name: 'Reintentar' }).click();
  await expect(rowsOf(page)).toHaveCount(1);
  await expect(region.getByRole('alert')).toHaveCount(0);
  await expect(region).toBeFocused();

  await page.unrouteAll();
  await answerWith(page, []);
  await page.goto('/caja/movimientos');
  await expect(
    region.getByText(`No hay movimientos en ${monthName(thisMonth())}.`),
  ).toBeVisible();
  await expect(rowsOf(page)).toHaveCount(0);
});

for (const colorScheme of themes)
  test(`the view passes axe and fits 1440, 1024 and 320 px with a long name, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const today = instant(isoDay(), '12:00').toISOString();
    const long = makeIn({ date: today, lastName: `Larga${'x'.repeat(50)}` });
    await answerWith(page, [
      long,
      makeOut({ date: today, lastName: 'Docente' }),
      makeIn({ date: daysAgo(2), lastName: 'Antigua', hours: '12.00' }),
    ]);
    for (const width of [1440, 1024, 320]) {
      await page.setViewportSize({ width, height: 700 });
      await page.goto('/caja/movimientos');
      await expect(rowOf(page, long).locator('a')).toBeVisible();
      await expectAccessible(page, 'main');
      await expectNoSidewaysScroll(page);
    }
  });
