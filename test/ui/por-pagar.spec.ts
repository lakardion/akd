import { expect, test, type Page } from '@playwright/test';
import type { Teacher } from '../../src/components/teacher-actions.tsx';
import {
  addMonths,
  day,
  fullName,
  money,
  monthName,
  thisMonth,
} from '../../src/format.ts';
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
const listCall = /teachers\.list/;
const dayMs = 86_400_000;

/** What `read` gives: the date is still a text. */
type Row = Omit<Teacher, 'unpaidSince'> & { unpaidSince: string | null };

const list = (page: Page): Promise<Row[]> => read(page, 'teachers.list');
const regionOf = (page: Page) =>
  page.getByRole('region', { name: 'Por pagar' });
/** The rows of teachers. A band has no link. */
const rowsOf = (page: Page) =>
  regionOf(page)
    .locator('tbody')
    .getByRole('row')
    .filter({ has: page.locator('a') });
const rowOfId = (page: Page, id: string) =>
  rowsOf(page).filter({ has: page.locator(`a[href="/profesores/${id}"]`) });
/** The address of the first link of each row. */
const idsOf = (page: Page) =>
  rowsOf(page).evaluateAll((rows) =>
    rows.map((row) => row.querySelector('a')!.getAttribute('href')),
  );
/** Answers the list with `rows`, which hold their dates as texts. */
const answerWith = (page: Page, rows: Row[]) =>
  answer(
    page,
    'teachers.list',
    rows,
    rows.flatMap((row, i) => (row.unpaidSince ? [`${i}.unpaidSince`] : [])),
  );
const hasUnpaid = (t: Row) => t.givenClasses + t.comingClasses > 0;
/** A band is a row with its title and no link, because a card has the same text. */
const bandOf = (page: Page, title: string) =>
  page
    .getByRole('row')
    .filter({ hasText: title })
    .filter({ hasNot: page.locator('a') });
const daysFromNow = (days: number) =>
  new Date(Date.now() + days * dayMs).toISOString();
const none = {
  givenAmount: '0.00',
  givenClasses: 0,
  dueAmount: '0.00',
  dueClasses: 0,
  comingAmount: '0.00',
  comingClasses: 0,
  unpaidSince: null,
};
const last = () => monthName(addMonths(thisMonth(), -1));

test('the tab opens Por pagar next to Por cobrar', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.goto('/caja/por-cobrar');
  const tab = page.getByRole('link', { name: 'Por pagar', exact: true });
  await expect(tab).not.toHaveAttribute('aria-current');
  await tab.click();
  await expect(page).toHaveURL('/caja/por-pagar');
  await expect(tab).toHaveAttribute('aria-current', 'page');
  await expect(regionOf(page)).toBeVisible();
});

test('the list has the teachers with unpaid classes, those due now first', async ({
  page,
}) => {
  const owed = (await list(page)).filter(hasUnpaid);
  expect(owed.length).toBeGreaterThan(0);
  const expected = [
    ...owed.filter((t) => t.dueClasses > 0),
    ...owed.filter((t) => t.dueClasses === 0),
  ].map((t) => `/profesores/${t.id}`);
  await page.setViewportSize(desktop);
  await page.goto('/caja/por-pagar');
  await expect.poll(() => idsOf(page)).toEqual(expected);
});

test('a row shows the given, the coming and the due classes', async ({
  page,
}) => {
  const base = (await list(page))[0]!;
  const make = (i: number, extra: Partial<Row>): Row => ({
    ...base,
    ...none,
    isActive: true,
    ...extra,
    id: crypto.randomUUID(),
    lastName: `Prueba${i}`,
  });
  const a = make(0, {
    givenAmount: '10000.00',
    givenClasses: 5,
    dueAmount: '6000.00',
    dueClasses: 3,
    comingAmount: '4000.00',
    comingClasses: 2,
    unpaidSince: daysFromNow(-40),
  });
  const b = make(1, {
    isActive: false,
    givenAmount: '1000.00',
    givenClasses: 1,
    dueAmount: '1000.00',
    dueClasses: 1,
    unpaidSince: daysFromNow(-35),
  });
  const c = make(2, {
    givenAmount: '2000.00',
    givenClasses: 1,
    unpaidSince: daysFromNow(-1),
  });
  const d = make(3, {
    comingAmount: '1500.00',
    comingClasses: 1,
    unpaidSince: daysFromNow(3),
  });
  const e = make(4, {});
  await answerWith(page, [c, a, e, d, b]);
  await page.setViewportSize(desktop);
  await page.goto('/caja/por-pagar');
  await expect(rowsOf(page)).toHaveCount(4);
  await expect
    .poll(() => idsOf(page))
    .toEqual([a, b, c, d].map((t) => `/profesores/${t.id}`));
  await expect(rowOfId(page, e.id)).toHaveCount(0);
  await expect(regionOf(page).getByRole('columnheader')).toHaveText([
    'Profesor',
    'Sin pagar desde',
    'Clases dadas',
    'Clases futuras',
    `Hasta fin de ${last()}`,
  ]);
  const since = (t: Row) => day(new Date(t.unpaidSince!));
  const cells = (t: Row) => rowOfId(page, t.id).getByRole('cell');
  const expected = [
    [
      a,
      [
        since(a),
        `${money(10000)} 5 clases`,
        `${money(4000)} 2 clases`,
        `${money(6000)} 3 clases`,
      ],
    ],
    [b, [since(b), `${money(1000)} 1 clase`, 'nada', `${money(1000)} 1 clase`]],
    [c, [since(c), `${money(2000)} 1 clase`, 'nada', 'nada']],
    [d, [since(d), 'nada', `${money(1500)} 1 clase`, 'nada']],
  ] as const;
  for (const [t, names] of expected) {
    await expect(cells(t)).toHaveCount(names.length);
    for (const [i, name] of names.entries())
      await expect(cells(t).nth(i)).toHaveAccessibleName(name);
  }
  const bands = regionOf(page).locator('tbody');
  await expect(bands).toHaveCount(2);
  for (const [i, title, note, rows] of [
    [0, 'Para pagar ahora', `clases hasta fin de ${last()}`, [a, b]],
    [
      1,
      `Solo clases de ${monthName(thisMonth())}`,
      'se pagan cuando termina el mes',
      [c, d],
    ],
  ] as const) {
    const band = bands.nth(i);
    await expect(
      bandOf(page, title).getByText(note, { exact: true }),
    ).toBeVisible();
    await expect
      .poll(() =>
        band
          .locator('a')
          .evaluateAll((l) => l.map((x) => x.getAttribute('href'))),
      )
      .toEqual(rows.map((t) => `/profesores/${t.id}`));
  }
  await expect(
    rowOfId(page, b.id).getByRole('rowheader', {
      name: `${fullName(b)} Inactivo`,
      exact: true,
    }),
  ).toBeVisible();

  await page.setViewportSize(phone);
  const card = (t: Row) => rowOfId(page, t.id);
  const label = (t: Row, text: string) =>
    expect(card(t).getByText(text, { exact: true })).toBeVisible();
  await label(a, '5 clases dadas');
  await label(a, '2 clases futuras');
  await label(a, 'Para pagar ahora');
  await label(b, '1 clase dada');
  await label(c, '1 clase dada');
  await label(d, '1 clase futura');
  await expect(card(d).getByText(/dadas|Para pagar ahora/)).toHaveCount(0);
  await expect(card(a).getByText('5 clases', { exact: true })).toBeHidden();
  const nothing = card(d).getByText(/^(nada|–)$/);
  await expect(nothing).toHaveCount(4);
  for (const mark of await nothing.all()) await expect(mark).toBeHidden();
  await expect(regionOf(page).getByText(/(^|\s)0 clases/)).toHaveCount(0);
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
  await page.goto('/caja/por-pagar');
  await expect(region.getByText('Cargando')).toHaveCount(1);
  release();
  await expect(rowsOf(page).first()).toBeVisible();
  await page.unroute(listCall);

  await page.route(listCall, (route) => route.abort());
  await page.goto('/caja/por-pagar');
  await expect(region.getByRole('alert')).toHaveText(
    'Algo salió mal. Probá de nuevo.',
  );
  await page.unroute(listCall);
  await region.getByRole('button', { name: 'Reintentar' }).click();
  await expect(rowsOf(page).first()).toBeVisible();
  await expect(region.getByRole('alert')).toHaveCount(0);
  await expect(region).toBeFocused();

  const [teacher] = await list(page);
  await answerWith(page, [{ ...teacher!, ...none }]);
  await page.goto('/caja/por-pagar');
  await expect(region.getByText('No hay nada para pagar.')).toBeVisible();
  await expect(rowsOf(page)).toHaveCount(0);
});

for (const colorScheme of themes)
  test(`the view passes axe and fits 1440, 1024 and 320 px with a long name, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const teachers = await list(page);
    const owed = teachers.find(hasUnpaid)!;
    const long = {
      ...owed,
      id: crypto.randomUUID(),
      lastName: `Larga${'x'.repeat(50)}`,
    };
    await answerWith(page, [...teachers, long]);
    for (const width of [1440, 1024, 320]) {
      await page.setViewportSize({ width, height: 700 });
      await page.goto('/caja/por-pagar');
      await expect(rowOfId(page, long.id)).toBeVisible();
      await expectAccessible(page, 'main');
      await expectNoSidewaysScroll(page);
    }
  });
