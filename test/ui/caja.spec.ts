import { expect, test, type Page } from '@playwright/test';
import type { Student } from '../../src/components/student-actions.tsx';
import {
  day,
  fullName,
  hours,
  instant,
  money,
  moneyText,
  monthName,
  studentsText,
  thisMonth,
} from '../../src/format.ts';
import { answer, post, read } from './api.ts';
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
/** The rows of students. A band has no link. */
const rowsOf = (page: Page) =>
  regionOf(page)
    .locator('tbody')
    .getByRole('row')
    .filter({ has: page.locator('a') });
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
const sumOf = (rows: Row[], key: 'debtAmount' | 'comingDebtAmount') =>
  rows.reduce((total, row) => total + Number(row[key]), 0);
/** An active student with a debt and a name that no other has. */
const debtorOf = (students: Row[]) =>
  students.find(
    (s) =>
      s.isActive &&
      Number(s.debtHours) > 0 &&
      Number(s.debtAmount) > 0 &&
      students.filter((o) => fullName(o) === fullName(s)).length === 1,
  )!;
/** The strip of totals. */
const stripOf = (page: Page) => regionOf(page).locator('dl');
const totalOf = (page: Page, label: string) =>
  stripOf(page).locator('div').filter({ hasText: label });
const bandOf = (page: Page, title: string) =>
  regionOf(page).getByRole('row').filter({ hasText: title });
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
    'Acciones',
  ]);
  /** Each value is in its own column. */
  const cellsOfA = rowOfId(page, ra.id).getByRole('cell');
  const valuesOfA = [
    `${since(ra)} hace 10 días`,
    `${money(6000)} ${hours(3)}`,
    `${money(4000)} ${hours(2)}`,
    `Debe ${money(10000)}`,
    `Cobrar a ${fullName(ra)} Acciones de ${fullName(ra)}`,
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
  await expect(stripOf(page).locator('dd', { hasText: '—' })).toHaveCount(3);
  release();
  await expect(rowsOf(page).first()).toBeVisible();
  await page.unroute(listCall);

  await page.route(listCall, (route) => route.abort());
  await page.goto('/caja/por-cobrar');
  await expect(region.getByRole('alert')).toHaveText(
    'Algo salió mal. Probá de nuevo.',
  );
  await expect(stripOf(page)).toHaveCount(0);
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
  await expect(stripOf(page)).toHaveCount(0);
});

test('the strip and the bands add up the debts of the list', async ({
  page,
}) => {
  const owing = (await list(page)).filter((s) => Number(s.debtHours) > 0);
  const start = Number(instant(`${thisMonth()}-01`));
  const month = monthName(thisMonth());
  const bands = [
    {
      title: `Deben desde antes de ${month}`,
      rows: owing.filter((s) => Number(new Date(s.debtSince!)) < start),
    },
    {
      title: `Deben desde ${month}`,
      rows: owing.filter((s) => Number(new Date(s.debtSince!)) >= start),
    },
  ].filter(({ rows }) => rows.length > 0);
  expect(bands.length).toBeGreaterThan(0);
  const total = sumOf(owing, 'debtAmount');
  const coming = sumOf(owing, 'comingDebtAmount');
  await page.setViewportSize(desktop);
  await page.goto('/caja/por-cobrar');
  await expect(totalOf(page, 'Total por cobrar')).toContainText(money(total));
  await expect(
    totalOf(page, 'Total por cobrar').getByText(studentsText(owing.length), {
      exact: true,
    }),
  ).toBeVisible();
  await expect(totalOf(page, 'De clases dadas')).toContainText(
    money(total - coming),
  );
  await expect(totalOf(page, 'De clases futuras')).toContainText(money(coming));
  await expect(regionOf(page).locator('tbody')).toHaveCount(bands.length);
  for (const { title, rows } of bands) {
    const band = bandOf(page, title);
    await expect(
      band.getByText(studentsText(rows.length), { exact: true }),
    ).toBeVisible();
    const given = sumOf(rows, 'debtAmount') - sumOf(rows, 'comingDebtAmount');
    await expect(band.getByRole('cell').nth(0)).toHaveText(money(given));
    await expect(band.getByRole('cell').nth(1)).toHaveText(
      money(sumOf(rows, 'comingDebtAmount')),
    );
    await expect(band.getByRole('cell').nth(2)).toHaveText(
      money(sumOf(rows, 'debtAmount')),
    );
  }
  await page.setViewportSize({ width: 320, height: 600 });
  for (const [label, value] of [
    ['Total por cobrar', total],
    ['De clases dadas', total - coming],
    ['De clases futuras', coming],
  ] as const) {
    await expect(totalOf(page, label)).toBeVisible();
    await expect(totalOf(page, label)).toContainText(money(value));
  }
  const band = bandOf(page, bands[0]!.title);
  await expect(band).toBeVisible();
  const cells = band.locator('td');
  await expect(cells).toHaveCount(4);
  for (const cell of await cells.all()) await expect(cell).toBeHidden();
});

test.describe('the band of a debt follows the first day of the month', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });
  const debtor = (row: Row, debtSince: Date): Row => ({
    ...row,
    isActive: true,
    debtHours: '1.00',
    debtAmount: '1000.00',
    comingDebtHours: '0.00',
    comingDebtAmount: '0.00',
    debtSince: debtSince.toISOString(),
  });

  test('a debt of the first minute is in the new band', async ({ page }) => {
    const [a, b] = (await list(page)) as [Row, Row];
    const start = instant(`${thisMonth()}-01`);
    const month = monthName(thisMonth());
    await answerWith(page, [
      debtor(a, new Date(Number(start) - 60_000)),
      debtor(b, start),
    ]);
    await page.setViewportSize(desktop);
    await page.goto('/caja/por-cobrar');
    const before = bandOf(page, `Deben desde antes de ${month}`);
    const since = bandOf(page, `Deben desde ${month}`);
    await expect(before.getByText('1 alumno', { exact: true })).toBeVisible();
    await expect(since.getByText('1 alumno', { exact: true })).toBeVisible();
    await expect(
      before.locator('xpath=following-sibling::tr[1]'),
    ).toContainText(fullName(a));
    await expect(since.locator('xpath=following-sibling::tr[1]')).toContainText(
      fullName(b),
    );
  });

  test('a band with no student does not show', async ({ page }) => {
    const [a] = (await list(page)) as [Row];
    await answerWith(page, [debtor(a, instant(`${thisMonth()}-01`))]);
    await page.setViewportSize(desktop);
    await page.goto('/caja/por-cobrar');
    await expect(rowsOf(page)).toHaveCount(1);
    await expect(regionOf(page).locator('tbody')).toHaveCount(1);
    await expect(
      bandOf(page, `Deben desde ${monthName(thisMonth())}`),
    ).toBeVisible();
  });
});

for (const via of ['button', 'menu'])
  test(`a cobro from the ${via} takes the row away and lowers the total`, async ({
    page,
  }) => {
    const students = await list(page);
    const debtor = debtorOf(students);
    const label = fullName(debtor);
    const owing = students.filter((s) => Number(s.debtHours) > 0);
    const total = sumOf(owing, 'debtAmount');
    const history = async () =>
      (
        await read(page, 'students.history', {
          studentId: debtor.id,
          month: thisMonth(),
        })
      ).filter((entry: { type: string }) => entry.type === 'payment');
    const before = new Set((await history()).map((p: { id: string }) => p.id));
    await page.setViewportSize(desktop);
    await page.goto('/caja/por-cobrar');
    await expect(totalOf(page, 'Total por cobrar')).toContainText(money(total));
    if (via === 'button')
      await page.getByRole('button', { name: `Cobrar a ${label}` }).click();
    else {
      await page.getByRole('button', { name: `Acciones de ${label}` }).click();
      await page.getByRole('menuitem', { name: 'Cobrar deuda' }).click();
    }
    const sheet = page.getByRole('dialog', { name: 'Cobrar deuda' });
    await sheet.getByRole('button', { name: 'Registrar cobro' }).click();
    await expect(sheet).toBeHidden();
    await expect(
      page.getByRole('button', { name: `Cobrar a ${label}` }),
    ).toHaveCount(0);
    await expect(totalOf(page, 'Total por cobrar')).toContainText(
      money(Math.round((total - Number(debtor.debtAmount)) * 100) / 100),
    );
    /** The row is gone, so the focus is in the section or on another row. */
    await expect(regionOf(page).locator(':focus, :scope:focus')).toHaveCount(1);
    const added = (await history()).filter(
      (p: { id: string }) => !before.has(p.id),
    );
    expect(added).toHaveLength(1);
    await post(page, 'payments.undo', { id: added[0].id });
  });

test('the menu of a row edits and deletes, and opens again after Escape', async ({
  page,
}) => {
  const student = debtorOf(await list(page));
  const label = fullName(student);
  await page.setViewportSize(desktop);
  await page.goto('/caja/por-cobrar');
  const menu = page.getByRole('button', { name: `Acciones de ${label}` });
  await menu.click();
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  const edit = page.getByRole('dialog', { name: 'Editar alumno' });
  await expect(edit.getByLabel('Apellido')).toHaveValue(student.lastName);
  await page.keyboard.press('Escape');
  await expect(edit).toBeHidden();
  await menu.click();
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  await expect(edit).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(edit).toBeHidden();
  await menu.click();
  await page.getByRole('menuitem', { name: 'Eliminar' }).click();
  const remove = page.getByRole('alertdialog');
  await expect(remove).toContainText(label);
  await page.keyboard.press('Escape');
  await expect(remove).toBeHidden();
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
