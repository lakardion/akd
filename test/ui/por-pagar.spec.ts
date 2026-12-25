import { expect, test, type Page } from '@playwright/test';
import type { Teacher } from '../../src/components/teacher-actions.tsx';
import {
  addMonths,
  day,
  fullName,
  money,
  monthName,
  teachersText,
  thisMonth,
} from '../../src/format.ts';
import { answer, makeTeacher, post, read } from './api.ts';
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
type Part = 'given' | 'due' | 'coming';
const sumOf = (rows: Row[], part: Part) =>
  rows.reduce((total, t) => total + Number(t[`${part}Amount`]), 0);
/** The text of a subtotal, or `null` when no row has a class in it. */
const subtotalOf = (rows: Row[], part: Part) =>
  rows.every((t) => t[`${part}Classes`] === 0)
    ? null
    : money(sumOf(rows, part));
/** A teacher with unpaid classes and a name that no other has. */
const payerOf = (teachers: Row[], is: (t: Row) => boolean = hasUnpaid) =>
  teachers.find(
    (t) =>
      is(t) && teachers.filter((o) => fullName(o) === fullName(t)).length === 1,
  )!;
/** The strip of totals. */
const stripOf = (page: Page) => regionOf(page).locator('dl');
const totalOf = (page: Page, label: string) =>
  stripOf(page).locator('div').filter({ hasText: label });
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
    'Acciones',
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
    const all = [...names, `Pagar a ${fullName(t)} Acciones de ${fullName(t)}`];
    await expect(cells(t)).toHaveCount(all.length);
    for (const [i, name] of all.entries())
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
          .getByRole('rowheader')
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
  for (const t of [a, b, c, d])
    await expect(
      card(t).getByRole('link', { name: `Pagar a ${fullName(t)}` }),
    ).toBeVisible();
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
  await expect(stripOf(page).locator('dd', { hasText: '—' })).toHaveCount(3);
  release();
  await expect(rowsOf(page).first()).toBeVisible();
  await page.unroute(listCall);

  await page.route(listCall, (route) => route.abort());
  await page.goto('/caja/por-pagar');
  await expect(region.getByRole('alert')).toHaveText(
    'Algo salió mal. Probá de nuevo.',
  );
  await expect(stripOf(page)).toHaveCount(0);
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
  await expect(stripOf(page)).toHaveCount(0);
});

test('the strip and the bands add up the list', async ({ page }) => {
  const owed = (await list(page)).filter(hasUnpaid);
  const due = owed.filter((t) => t.dueClasses > 0);
  expect(due.length).toBeGreaterThan(0);
  const bands = [
    { title: 'Para pagar ahora', rows: due },
    {
      title: `Solo clases de ${monthName(thisMonth())}`,
      rows: owed.filter((t) => t.dueClasses === 0),
    },
  ].filter(({ rows }) => rows.length > 0);
  const totals = [
    ['Para pagar ahora', 'due'],
    ['Total clases dadas', 'given'],
    ['Clases futuras', 'coming'],
  ] as const;
  await page.setViewportSize(desktop);
  await page.goto('/caja/por-pagar');
  for (const [label, part] of totals)
    await expect(totalOf(page, label)).toContainText(money(sumOf(owed, part)));
  await expect(
    totalOf(page, 'Para pagar ahora').getByText(
      `${teachersText(due.length)}, clases hasta fin de ${last()}`,
      { exact: true },
    ),
  ).toBeVisible();
  await expect(regionOf(page).locator('tbody')).toHaveCount(bands.length);
  for (const { title, rows } of bands) {
    const cells = bandOf(page, title).getByRole('cell');
    for (const [i, part] of (['given', 'coming', 'due'] as const).entries()) {
      const text = subtotalOf(rows, part);
      if (text === null)
        await expect(cells.nth(i)).toHaveAccessibleName('nada');
      else await expect(cells.nth(i)).toHaveText(text);
    }
  }
  await page.setViewportSize({ width: 320, height: 600 });
  for (const [label, part] of totals) {
    await expect(totalOf(page, label)).toBeVisible();
    await expect(totalOf(page, label)).toContainText(money(sumOf(owed, part)));
  }
  const band = bandOf(page, bands[0]!.title);
  await expect(band).toBeVisible();
  const cells = band.locator('td');
  await expect(cells).toHaveCount(4);
  for (const cell of await cells.all()) await expect(cell).toBeHidden();
});

test('a subtotal with no class is a dash, and nobody due has its own note', async ({
  page,
}) => {
  const base = (await list(page))[0]!;
  const make = (i: number): Row => ({
    ...base,
    ...none,
    isActive: true,
    id: crypto.randomUUID(),
    lastName: `Prueba${i}`,
    givenAmount: '2000.00',
    givenClasses: 1,
    unpaidSince: daysFromNow(-1),
  });
  await answerWith(page, [make(0), make(1)]);
  await page.setViewportSize(desktop);
  await page.goto('/caja/por-pagar');
  await expect(
    totalOf(page, 'Para pagar ahora').getByText(
      `Nada sin pagar hasta fin de ${last()}`,
      { exact: true },
    ),
  ).toBeVisible();
  await expect(totalOf(page, 'Total clases dadas')).toContainText(money(4000));
  const cells = bandOf(
    page,
    `Solo clases de ${monthName(thisMonth())}`,
  ).getByRole('cell');
  await expect(cells.nth(0)).toHaveText(money(4000));
  await expect(cells.nth(1)).toHaveAccessibleName('nada');
  await expect(cells.nth(2)).toHaveAccessibleName('nada');
});

test('a payment from the row takes the teacher out of the due band', async ({
  page,
}) => {
  const teachers = await list(page);
  const payer = payerOf(teachers, (t) => t.dueClasses > 0);
  const label = fullName(payer);
  const owed = teachers.filter(hasUnpaid);
  const history = async () =>
    (
      await read(page, 'teachers.history', {
        teacherId: payer.id,
        month: thisMonth(),
      })
    ).filter((entry: { type: string }) => entry.type === 'payment');
  const before = new Set((await history()).map((p: { id: string }) => p.id));
  await page.setViewportSize(desktop);
  await page.goto('/caja/por-pagar');
  const due = sumOf(owed, 'due');
  const given = sumOf(owed, 'given');
  const lowered = (total: number, part: number) =>
    money(Math.round((total - part) * 100) / 100);
  await expect(totalOf(page, 'Para pagar ahora')).toContainText(money(due));
  try {
    await page.getByRole('link', { name: `Pagar a ${label}` }).click();
    await expect(page).toHaveURL(`/profesores/${payer.id}/pago`);
    await page.getByRole('button', { name: 'Registrar pago' }).click();
    await expect(page).toHaveURL(new RegExp(`/profesores/${payer.id}$`));
    await page.getByRole('link', { name: 'Caja', exact: true }).click();
    await page.getByRole('link', { name: 'Por pagar', exact: true }).click();
    const paid = Number(payer.dueAmount);
    await expect(totalOf(page, 'Para pagar ahora')).toContainText(
      lowered(due, paid),
    );
    await expect(totalOf(page, 'Total clases dadas')).toContainText(
      lowered(given, paid),
    );
    await expect(
      regionOf(page)
        .locator('tbody')
        .filter({ hasText: `clases hasta fin de ${last()}` })
        .locator(`a[href="/profesores/${payer.id}"]`),
    ).toHaveCount(0);
  } finally {
    const added = (await history()).filter(
      (p: { id: string }) => !before.has(p.id),
    );
    for (const { id } of added)
      await post(page, 'teacherPayments.undo', { id });
  }
});

test('the menu of a row edits and deletes, and opens again after Escape', async ({
  page,
}) => {
  const teacher = payerOf(await list(page));
  const label = fullName(teacher);
  await page.setViewportSize(desktop);
  await page.goto('/caja/por-pagar');
  const menu = page.getByRole('button', { name: `Acciones de ${label}` });
  await menu.click();
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  const edit = page.getByRole('dialog', { name: 'Editar profesor' });
  await expect(edit.getByLabel('Apellido')).toHaveValue(teacher.lastName);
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

test('a deletion that takes the row away leaves the focus in the section', async ({
  page,
}) => {
  const made = await makeTeacher(page);
  const row: Row = {
    ...(await list(page))[0]!,
    ...none,
    isActive: true,
    id: made.id,
    name: made.name,
    lastName: made.lastName,
    comingAmount: '1000.00',
    comingClasses: 1,
    unpaidSince: daysFromNow(3),
  };
  await answerWith(page, [row]);
  await page.setViewportSize(desktop);
  await page.goto('/caja/por-pagar');
  await expect(rowOfId(page, made.id)).toBeVisible();
  await page.getByRole('button', { name: `Acciones de ${made.label}` }).click();
  await page.getByRole('menuitem', { name: 'Eliminar' }).click();
  await page.unrouteAll();
  await page.getByRole('button', { name: 'Eliminar profesor' }).click();
  await expect(page.getByRole('alertdialog')).toBeHidden();
  await expect(rowOfId(page, made.id)).toHaveCount(0);
  await expect(regionOf(page).locator(':focus, :scope:focus')).toHaveCount(1);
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
