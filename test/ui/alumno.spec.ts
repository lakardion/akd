import { expect, test, type Page } from '@playwright/test';
import type { Student } from '../../src/components/student-actions.tsx';
import {
  addMonths,
  day,
  fullName,
  hours,
  hoursText,
  isoDay,
  methodLabels,
  money,
  moneyText,
  monthName,
  thisMonth,
  times,
} from '../../src/format.ts';
import { answer, makeStudent, post, read } from './api.ts';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  failOnPageFailures,
  themes,
} from './checks.ts';

let isRefusing = false;
test.beforeEach(() => {
  isRefusing = false;
});
failOnPageFailures(
  (response) => isRefusing && /students\.single/.test(response.url()),
);

const list = (page: Page): Promise<Student[]> => read(page, 'students.list');
const paneOf = (page: Page) => page.locator('[data-slot=person-pane]');
const single = /students\.single/;
const debts = /students\.debts/;
const listCall = /students\.list/;
const nextCall = /classSessions\.next/;
const historyCall = /students\.history/;
const history = (page: Page) => page.locator('#historial');
const rowsOf = (page: Page) =>
  history(page)
    .getByRole('row')
    .filter({ has: page.getByRole('cell') });

type Entry = {
  id: string;
  type: 'payment' | 'class';
  date: string;
  hours: string;
  value?: string;
  paymentMethod?: keyof typeof methodLabels;
  teacherName?: string;
  teacherLastName?: string;
  isGiven?: boolean;
  debtHours?: string;
  isDebtPayment?: boolean;
};
const isComing = (e: Entry) => e.type === 'class' && !e.isGiven;
/** The order of the rows: the coming classes first, then the rest, each newest first. */
const ordered = (rows: Entry[]) => [
  ...rows.filter(isComing),
  ...rows.filter((e) => !isComing(e)),
];
const historyOf = (page: Page, studentId: string, month: string) =>
  read(page, 'students.history', { studentId, month }) as Promise<Entry[]>;
/** The first student and month of the last 3 whose history fits. */
const monthWith = async (page: Page, fits: (rows: Entry[]) => boolean) => {
  for (const student of await list(page))
    for (const back of [0, 1, 2]) {
      const month = addMonths(thisMonth(), -back);
      const entries = await historyOf(page, student.id, month);
      if (fits(entries)) return { student, month, entries };
    }
  throw new Error('No month fits');
};
const withPayment = (rows: Entry[]) => rows.some((e) => e.type === 'payment');

type Next = {
  date: string;
  hours: string;
  teacherName: string;
  teacherLastName: string;
};
type Debt = { date: string; amount: string };
const debtsOf = (page: Page, studentId: string): Promise<Debt[]> =>
  read(page, 'students.debts', { studentId });
const nextOf = (page: Page, studentId: string): Promise<Next[]> =>
  read(page, 'classSessions.next', { studentId });
const nextRegion = (page: Page) =>
  paneOf(page).getByRole('region', { name: 'Próximas clases' });
const owedLink = (page: Page) =>
  paneOf(page).getByText('Ver clases adeudadas', { exact: true });
/** An active student with a debt and a coming class. */
const debtorWithComing = async (page: Page) =>
  (await list(page)).find(
    (s) =>
      s.isActive && Number(s.debtHours) > 0 && Number(s.comingDebtAmount) > 0,
  )!;

test('a student with a debt shows it, the coming part and the studies', async ({
  page,
}) => {
  const debtor = (await list(page)).find(
    (s) =>
      Number(s.debtHours) > 0 && Number(s.comingDebtAmount) > 0 && s.course,
  )!;
  await page.goto(`/alumnos/${debtor.id}`);
  const pane = paneOf(page);
  await expect(pane.getByText(money(debtor.debtAmount))).toBeVisible();
  await expect(pane.getByText(hours(debtor.debtHours))).toBeVisible();
  await expect(
    pane.getByText(
      `Incluye ${moneyText(debtor.comingDebtAmount)} de clases futuras`,
    ),
  ).toBeVisible();
  const studies = [debtor.course, debtor.faculty, debtor.university]
    .filter(Boolean)
    .join(' · ');
  await expect(pane.getByText(studies)).toBeVisible();
  await expect(
    pane.getByRole('button', { name: 'Cobrar deuda' }),
  ).toBeVisible();
});

test('hours in favor, and neither hours nor debt', async ({ page }) => {
  const saved = (await list(page)).find(
    (s) => Number(s.debtHours) === 0 && Number(s.balance) > 0,
  )!;
  await page.goto(`/alumnos/${saved.id}`);
  const pane = paneOf(page);
  await expect(pane.getByText('Horas a favor')).toBeVisible();
  await expect(pane.getByText(hours(saved.balance))).toBeVisible();
  await expect(
    pane.getByRole('button', { name: 'Registrar cobro' }),
  ).toBeVisible();

  const { id } = await makeStudent(page);
  await page.goto(`/alumnos/${id}`);
  await expect(pane.getByText(hours(0))).toBeVisible();
  await expect(
    pane.getByRole('button', { name: 'Registrar cobro' }),
  ).toBeVisible();
});

test('a debt and hours in favor show together', async ({ page }) => {
  const debtor = (await list(page)).find((s) => Number(s.debtHours) > 0)!;
  const both = { ...debtor, balance: '3.50' };
  await answer(page, 'students.single', both);
  await page.goto(`/alumnos/${debtor.id}`);
  const pane = paneOf(page);
  await expect(pane.getByText(money(debtor.debtAmount))).toBeVisible();
  await expect(
    pane.getByText(`Tiene ${hoursText(both.balance)} a favor`),
  ).toBeVisible();
});

test('an inactive student cannot get a class but can pay', async ({ page }) => {
  const { id } = await makeStudent(page);
  await post(page, 'students.active', { id, isActive: false });
  await page.goto(`/alumnos/${id}`);
  const pane = paneOf(page);
  const addClass = pane.getByRole('button', { name: 'Agregar clase' });
  await expect(addClass).toBeDisabled();
  await expect(addClass).toHaveAccessibleDescription(
    'Para agregar una clase, primero activá al alumno.',
  );
  await expect(
    pane.getByRole('button', { name: 'Registrar cobro' }),
  ).toBeEnabled();
  await expect(pane.getByText('Inactivo', { exact: true })).toBeVisible();

  await post(page, 'students.active', { id, isActive: true });
  await page.reload();
  await expect(addClass).toBeEnabled();
  await expect(pane.getByText('Inactivo', { exact: true })).toHaveCount(0);
});

test('a bad address and an unknown student say that it does not exist', async ({
  page,
}) => {
  isRefusing = true;
  for (const id of ['zzz', '00000000-0000-4000-8000-000000000000']) {
    await page.goto(`/alumnos/${id}`);
    await expect(page.getByText('El alumno no existe.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver alumnos' })).toBeVisible();
  }
  await page.getByRole('link', { name: 'Ver alumnos' }).click();
  await expect(page).toHaveURL(/\/alumnos$/);
});

test('"Reintentar" loads the page after a failed load', async ({ page }) => {
  const { id, label } = await makeStudent(page);
  await page.route(single, (route) => route.abort());
  await page.goto(`/alumnos/${id}`);
  const pane = paneOf(page);
  await expect(pane.getByRole('alert')).toBeVisible();
  await page.unroute(single);
  await pane.getByRole('button', { name: 'Reintentar' }).click();
  await expect(pane.getByRole('heading', { level: 1 })).toHaveText(label);
  await expect(pane.getByRole('alert')).toHaveCount(0);
});

test('on a phone the two buttons stay at the top while the page scrolls', async ({
  page,
}) => {
  const { id } = await makeStudent(page);
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto(`/alumnos/${id}`);
  const pane = paneOf(page);
  const buttons = [
    pane.getByRole('button', { name: 'Registrar cobro' }),
    pane.getByRole('button', { name: 'Agregar clase' }),
  ];
  await expect(buttons[0]!).toBeVisible();
  await page.locator('#historial').evaluate((history) => {
    history.style.minHeight = '3000px';
  });
  await page.locator('main').evaluate((main) => main.scrollTo(0, 3000));
  const top = (await page.locator('main').boundingBox())!.y;
  for (const button of buttons) {
    await expect(button).toBeInViewport();
    expect((await button.boundingBox())!.y - top).toBeLessThan(40);
  }
});

test('on a desktop the pane stays in view while the history scrolls', async ({
  page,
}) => {
  const { id } = await makeStudent(page);
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.goto(`/alumnos/${id}`);
  const heading = paneOf(page).getByRole('heading', { level: 1 });
  await expect(heading).toBeVisible();
  await page.locator('#historial').evaluate((history) => {
    history.style.minHeight = '3000px';
  });
  await page.locator('main').evaluate((main) => main.scrollTo(0, 3000));
  await expect(heading).toBeInViewport();
});

test('a failed refresh keeps the old data with the error above it', async ({
  page,
}) => {
  const debtor = (await list(page)).find((s) => Number(s.debtHours) > 0)!;
  await page.goto(`/alumnos/${debtor.id}`);
  const pane = paneOf(page);
  /** The refresh also asks for the next classes, so the pane can show a second alert. */
  const account = pane.locator('div:has(> dl)');
  await expect(pane.getByText(money(debtor.debtAmount))).toBeVisible();
  await page.route(single, (route) => route.abort());
  await page.evaluate(() =>
    window.dispatchEvent(new Event('visibilitychange')),
  );
  await expect(account.getByRole('alert')).toBeVisible();
  await expect(pane.getByText(money(debtor.debtAmount))).toBeVisible();
  await page.unroute(single);
  await account.getByRole('button', { name: 'Reintentar' }).click();
  await expect(account.getByRole('alert')).toHaveCount(0);
  await expect(pane.getByText(money(debtor.debtAmount))).toBeVisible();
});

test('on a phone the sticky actions do not hide a focused control', async ({
  page,
}) => {
  const { id } = await makeStudent(page);
  await post(page, 'students.active', { id, isActive: false });
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto(`/alumnos/${id}`);
  const previous = page.locator('#historial').getByRole('button', {
    name: 'Mes anterior',
  });
  await expect(previous).toBeVisible();
  await page.locator('#historial').evaluate((history) => {
    history.style.minHeight = '3000px';
  });
  const addClass = paneOf(page).getByRole('button', { name: 'Agregar clase' });
  /** Behind the bar, where the browser thinks that the button is in view. */
  await previous.evaluate((button) => {
    const main = document.querySelector('main')!;
    main.scrollBy(
      0,
      button.getBoundingClientRect().top -
        main.getBoundingClientRect().top -
        10,
    );
  });
  await previous.focus();
  await expect(previous).toBeInViewport();
  const bar = (await addClass.locator('..').boundingBox())!;
  expect((await previous.boundingBox())!.y).toBeGreaterThanOrEqual(
    bar.y + bar.height,
  );
});

for (const colorScheme of themes)
  test(`the pane passes axe and fits 320 px with a long name, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const debtor = (await list(page)).find((s) => Number(s.debtHours) > 0)!;
    const lastName = `Larga${'x'.repeat(50)}`;
    const long = { name: 'Prueba', lastName };
    const created = await post(page, 'students.create', long);
    const { id } = (await created.json()).result.data.json;
    const inactive = await makeStudent(page);
    await post(page, 'students.active', {
      id: inactive.id,
      isActive: false,
    });
    const owed = await debtsOf(page, debtor.id);
    const paid = await monthWith(
      page,
      (rows) => withPayment(rows) && rows.some((e) => e.type === 'class'),
    );
    const owing = await monthWith(page, (rows) =>
      rows.some((e) => Number(e.debtHours) > 0),
    );
    for (const size of [
      { width: 1440, height: 900 },
      { width: 320, height: 700 },
    ]) {
      await page.setViewportSize(size);
      for (const [student, label, month] of [
        [debtor.id, fullName(debtor)],
        [id, fullName(long)],
        [inactive.id, inactive.label],
        [paid.student.id, fullName(paid.student), paid.month],
        [owing.student.id, fullName(owing.student), owing.month],
      ] as const) {
        await page.goto(`/alumnos/${student}${month ? `?mes=${month}` : ''}`);
        await expect(
          paneOf(page).getByRole('heading', { level: 1 }),
        ).toHaveText(label!);
        if (student === debtor.id) {
          await owedLink(page).click();
          await expect(
            paneOf(page).locator('details').getByRole('listitem'),
          ).toHaveCount(owed.length);
        }
        await expect(
          page.getByRole('status').filter({ hasText: 'Cargando' }),
        ).toHaveCount(0);
        await expectAccessible(page);
        await expectNoSidewaysScroll(page);
      }
    }
  });

test('the next classes equal the API, and a new student has none', async ({
  page,
}) => {
  const debtor = await debtorWithComing(page);
  const rows = await nextOf(page, debtor.id);
  expect(rows.length).toBeGreaterThan(0);
  await page.goto(`/alumnos/${debtor.id}`);
  const items = nextRegion(page).getByRole('listitem');
  await expect(items).toHaveCount(rows.length);
  for (const [index, row] of rows.entries()) {
    const date = new Date(row.date);
    await expect(items.nth(index)).toContainText(day(date));
    await expect(items.nth(index)).toContainText(times(date, row.hours));
    await expect(items.nth(index)).toContainText(
      fullName({ name: row.teacherName, lastName: row.teacherLastName }),
    );
  }

  const { id } = await makeStudent(page);
  await page.goto(`/alumnos/${id}`);
  await expect(
    nextRegion(page).getByText('No hay clases programadas.'),
  ).toBeVisible();
  await expect(nextRegion(page).getByRole('listitem')).toHaveCount(0);
});

test('the owed classes equal the API, and a student with no debt has none', async ({
  page,
}) => {
  const debtor = await debtorWithComing(page);
  const rows = await debtsOf(page, debtor.id);
  await page.goto(`/alumnos/${debtor.id}`);
  const details = paneOf(page).locator('details');
  await owedLink(page).click();
  const items = details.getByRole('listitem');
  await expect(items).toHaveCount(rows.length);
  for (const [index, row] of rows.entries())
    await expect(items.nth(index)).toContainText(money(row.amount));

  const { id } = await makeStudent(page);
  await page.goto(`/alumnos/${id}`);
  await expect(nextRegion(page)).toBeVisible();
  await expect(owedLink(page)).toHaveCount(0);
});

test('a cobro with the owed list open asks for the debts once for the sheet and not after the save', async ({
  page,
}) => {
  const debtor = await debtorWithComing(page);
  const rows = await debtsOf(page, debtor.id);
  let asked = 0;
  page.on('request', (request) => debts.test(request.url()) && asked++);
  await page.goto(`/alumnos/${debtor.id}`);
  const pane = paneOf(page);
  await owedLink(page).click();
  await expect(pane.locator('details').getByRole('listitem')).toHaveCount(
    rows.length,
  );
  expect(asked).toBe(1);
  await pane.getByRole('button', { name: 'Cobrar deuda' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('listitem')).toHaveCount(rows.length);
  expect(asked).toBe(2);
  await sheet.getByRole('button', { name: 'Registrar cobro' }).click();
  await expect(
    page.getByText(
      `Cobraste ${moneyText(debtor.debtAmount)} a ${fullName(debtor)}.`,
    ),
  ).toBeVisible();
  await expect(sheet).toBeHidden();
  await expect(owedLink(page)).toHaveCount(0);
  expect(asked).toBe(2);

  const history = await read(page, 'students.history', {
    studentId: debtor.id,
    month: thisMonth(),
  });
  const payment = history.find(
    (entry: { type: string; date: string; value: string }) =>
      entry.type === 'payment' &&
      isoDay(new Date(entry.date)) === isoDay() &&
      entry.value === debtor.debtAmount,
  );
  await post(page, 'payments.undo', { id: payment.id });
});

test('the menu has no cobro, "Editar" opens twice, and a cobro during a fade stays', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const { id, name, lastName } = await makeStudent(page);
  await page.goto(`/alumnos/${id}`);
  const pane = paneOf(page);
  const menu = pane.getByRole('button', { name: /^Acciones de / });
  await menu.click();
  await expect(
    page.getByRole('menuitem', { name: 'Registrar cobro' }),
  ).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  const sheet = page.getByRole('dialog');
  const renamed = `${lastName}B`;
  await sheet.getByLabel('Apellido').fill(renamed);
  await sheet.getByRole('button', { name: 'Guardar alumno' }).click();
  await expect(sheet).toBeHidden();
  await expect(pane.getByRole('heading', { level: 1 })).toHaveText(
    fullName({ name, lastName: renamed }),
  );

  await menu.click();
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await menu.click();
  await page.getByRole('menuitem', { name: 'Eliminar' }).click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await pane.getByRole('button', { name: 'Registrar cobro' }).click();
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(500);
  await expect(sheet).toBeVisible();
});

test('"Eliminar" goes to the list and does not ask for the deleted student again', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const { id, label } = await makeStudent(page);
  await page.goto('/alumnos');
  await page.getByRole('link', { name: label, exact: true }).click();
  await expect(page).toHaveURL(`/alumnos/${id}`);
  await paneOf(page)
    .getByRole('button', { name: /^Acciones de / })
    .click();
  await page.getByRole('menuitem', { name: 'Eliminar' }).click();
  let asked = 0;
  page.on('request', (request) => single.test(request.url()) && asked++);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(listCall, async (route) => {
    await held;
    await route.continue();
  });
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Eliminar alumno' })
    .click();
  await expect(page).toHaveURL(/\/alumnos$/);
  await expect(
    page.getByRole('link', { name: label, exact: true }),
  ).toHaveCount(0);
  release();
  await expect(
    page.getByText(`${label} ya no está entre los alumnos activos.`),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Agregar alumno' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(asked).toBe(0);
  await page.keyboard.press('Escape');
  await page.goBack();
  await expect(page).not.toHaveURL(`/alumnos/${id}`);
});

test('a failed load of the next classes shows its own error and retries', async ({
  page,
}) => {
  const debtor = await debtorWithComing(page);
  const rows = await nextOf(page, debtor.id);
  await page.route(nextCall, (route) => route.abort());
  await page.goto(`/alumnos/${debtor.id}`);
  const region = nextRegion(page);
  await expect(region.getByRole('alert')).toBeVisible();
  await expect(paneOf(page).getByText(money(debtor.debtAmount))).toBeVisible();
  await page.unroute(nextCall);
  await region.getByRole('button', { name: 'Reintentar' }).click();
  await expect(region.getByRole('listitem')).toHaveCount(rows.length);
  await expect(region.getByRole('alert')).toHaveCount(0);
});

test('"Ir al historial" moves the focus there on a phone and is hidden on a desktop', async ({
  page,
}) => {
  const debtor = await debtorWithComing(page);
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto(`/alumnos/${debtor.id}`);
  const link = nextRegion(page).getByRole('link', { name: 'Ir al historial' });
  const history = page.locator('#historial');
  await expect(
    history.getByRole('button', { name: 'Mes anterior' }),
  ).toBeVisible();
  await history.evaluate((element) => {
    element.style.minHeight = '3000px';
  });
  await link.click();
  await expect(history).toBeFocused();
  expect(new URL(page.url()).hash).toBe('');
  const bar = (await paneOf(page)
    .getByRole('button', { name: 'Agregar clase' })
    .locator('..')
    .boundingBox())!;
  const first = (await history.getByRole('button').first().boundingBox())!;
  expect(first.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  expect(first.y).toBeLessThan(bar.y + bar.height + 60);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(link).toBeHidden();
});

test('a month shows its entries in order, with the totals of the API', async ({
  page,
}) => {
  const { student, month, entries } = await monthWith(
    page,
    (rows) => withPayment(rows) && rows.some((e) => e.type === 'class'),
  );
  await page.goto(`/alumnos/${student.id}?mes=${month}`);
  const rows = rowsOf(page);
  await expect(rows).toHaveCount(entries.length + 1);
  await expect(history(page).getByRole('columnheader')).toHaveText([
    'Fecha',
    'Detalle',
    'Usó',
    'Compró',
  ]);
  for (const [i, e] of ordered(entries).entries()) {
    const cells = rows.nth(i).getByRole('cell');
    const exact = (cell: number, text: string) =>
      expect(cells.nth(cell).getByText(text, { exact: true })).toBeVisible();
    await expect(cells.nth(0)).toHaveText(day(new Date(e.date)));
    if (e.type === 'payment') {
      await expect(cells.nth(1).getByRole('strong')).toHaveText(
        e.isDebtPayment ? 'Cobro de deuda' : 'Cobro',
      );
      await expect(cells.nth(1)).toContainText(methodLabels[e.paymentMethod!]);
      await expect(
        cells.nth(1).getByRole('button', { name: /^Deshacer/ }),
      ).toBeVisible();
      await expect(cells.nth(2)).toBeEmpty();
      await exact(3, hours(e.hours));
      await exact(3, money(e.value!));
    } else {
      await expect(cells.nth(1)).toContainText(
        times(new Date(e.date), e.hours),
      );
      await expect(cells.nth(1)).toContainText(
        fullName({ name: e.teacherName!, lastName: e.teacherLastName! }),
      );
      await exact(2, hours(e.hours));
      await expect(cells.nth(3)).toBeEmpty();
    }
  }
  const sum = (type: Entry['type']) =>
    entries
      .filter((e) => e.type === type)
      .reduce((n, e) => n + Number(e.hours), 0);
  const total = rows.last();
  await expect(total.getByRole('rowheader')).toHaveText('Total del mes');
  await expect(total.getByRole('cell')).toHaveText([
    '',
    `Usó ${hours(sum('class'))}`,
    `Compró ${hours(sum('payment'))}`,
  ]);
});

test('the coming classes have their group, and "Debe" marks the owed ones', async ({
  page,
}) => {
  const lesson = {
    type: 'class',
    hours: '2.00',
    teacherName: 'Ana',
    teacherLastName: 'Paz',
  } as const;
  const given = {
    ...lesson,
    id: 'c',
    date: '2020-01-10T22:00:00.000Z',
    isGiven: true,
    debtHours: '2.00',
  };
  const coming = {
    ...lesson,
    id: 'a',
    date: '2099-01-15T22:00:00.000Z',
    isGiven: false,
    debtHours: '1.00',
  };
  const paid = {
    id: 'b',
    type: 'payment',
    date: '2020-01-12T15:00:00.000Z',
    hours: '1.00',
    value: '1000.00',
    paymentMethod: 'CASH',
  } as const;
  await answer(
    page,
    'students.history',
    [given, coming, paid],
    ['0.date', '1.date', '2.date'],
  );
  await page.goto(`/alumnos/${(await list(page))[0]!.id}`);
  const groups = history(page).locator('tbody');
  await expect(groups.getByRole('rowheader')).toHaveText([
    'Clases futuras',
    'Hasta hoy',
  ]);
  const rowsIn = (group: number) =>
    groups
      .nth(group)
      .getByRole('row')
      .filter({ has: page.getByRole('cell') });
  const future = new Date(coming.date);
  await expect(rowsIn(0)).toHaveCount(1);
  await expect(rowsIn(0)).toContainText(day(future));
  await expect(rowsIn(0)).toContainText(times(future, coming.hours));
  await expect(rowsIn(0)).toContainText(`Debe ${hoursText(1)}`);
  await expect(rowsIn(0)).toHaveClass(/text-muted-foreground/);
  await expect(rowsIn(1)).toHaveCount(2);
  await expect(rowsIn(1).first()).toContainText(day(new Date(given.date)));
  await expect(rowsIn(1).first()).toContainText('Debe');
  await expect(rowsIn(1).first()).not.toContainText(/Debe\s+\d/);
  await expect(rowsIn(1).last()).toContainText(day(new Date(paid.date)));
});

test('a month with none has its own address, and "Back" returns', async ({
  page,
}) => {
  const { id } = await makeStudent(page);
  const status = history(page)
    .getByRole('group', { name: 'Mes' })
    .getByRole('status');
  const previous = addMonths(thisMonth(), -1);
  await page.goto(`/alumnos/${id}`);
  await expect(
    history(page).getByText(`No hay movimientos en ${monthName(thisMonth())}.`),
  ).toBeVisible();
  await history(page).getByRole('button', { name: 'Mes anterior' }).click();
  await expect(status).toHaveText(monthName(previous));
  expect(new URL(page.url()).searchParams.get('mes')).toBe(previous);
  await page.goBack();
  await expect(status).toHaveText(monthName(thisMonth()));
  expect(new URL(page.url()).search).toBe('');
  await history(page).getByRole('button', { name: 'Mes anterior' }).click();
  await history(page).getByRole('button', { name: 'Este mes' }).click();
  await expect(status).toHaveText(monthName(thisMonth()));
  await expect(
    history(page).getByRole('button', { name: 'Mes anterior' }),
  ).toBeFocused();
  expect(new URL(page.url()).search).toBe('');
  await page.goto(`/alumnos/${id}?mes=2026-13`);
  await expect(status).toHaveText(monthName(thisMonth()));
});

/** Opens the page of a new student with a cobro of 1 h and one of 2 h, and gives the undo buttons. Each has its own name. */
const openWithTwoPayments = async (page: Page) => {
  const student = await makeStudent(page);
  const rates = await read(page, 'rates.hourRates', { type: 'STUDENT' });
  const rate = rates.find((row: { rate: string }) => Number(row.rate) > 0);
  for (const hours of ['1', '2'])
    await post(
      page,
      'payments.create',
      {
        studentId: student.id,
        date: new Date().toISOString(),
        paymentMethod: 'CASH',
        purchase: { hourRateId: rate.id, hours },
      },
      ['date'],
    );
  await page.goto(`/alumnos/${student.id}`);
  return history(page).getByRole('button', { name: /^Deshacer el cobro/ });
};

test('on a phone the month buttons stay in place when a month has fewer rows', async ({
  page,
}) => {
  const debtor = await debtorWithComing(page);
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto(`/alumnos/${debtor.id}`);
  await expect(nextRegion(page).getByRole('listitem').first()).toBeVisible();
  await expect(
    history(page).getByRole('button', { name: 'Mes anterior' }),
  ).toBeVisible();
  await expect(history(page).getByText('Cargando')).toHaveCount(0);
  await nextRegion(page).getByRole('link', { name: 'Ir al historial' }).click();
  const next = history(page).getByRole('button', { name: 'Mes siguiente' });
  const before = (await next.boundingBox())!.y;
  const status = history(page)
    .getByRole('group', { name: 'Mes' })
    .getByRole('status');
  for (const month of [1, 2]) {
    await next.click();
    await expect(status).toHaveText(monthName(addMonths(thisMonth(), month)));
  }
  await expect(history(page).getByText(/^No hay movimientos en/)).toBeVisible();
  expect((await next.boundingBox())!.y).toBe(before);
});

test('after an undo the focus stays in the history', async ({ page }) => {
  const undo = await openWithTwoPayments(page);
  const dialog = page.getByRole('alertdialog');
  for (const left of [1, 0]) {
    await undo.first().click();
    await dialog.getByRole('button', { name: 'Deshacer cobro' }).click();
    await expect(dialog).toBeHidden();
    await expect(undo).toHaveCount(left);
    await expect(page.locator('#historial:focus-within')).toHaveCount(1);
  }
});

test('a second undo during the fade of the first stays open', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const undo = await openWithTwoPayments(page);
  const label = (await undo.nth(1).getAttribute('aria-label'))!;
  const value = label.replace(/^Deshacer el cobro de (.*) del .*$/, '$1');
  await undo.first().click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Cancelar' })
    .click();
  await undo.nth(1).click();
  await page.waitForTimeout(500);
  await expect(page.getByRole('alertdialog')).toContainText(value);
});

test('on a phone the totals come first and each day shows once', async ({
  page,
}) => {
  const { student, month, entries } = await monthWith(page, withPayment);
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto(`/alumnos/${student.id}?mes=${month}`);
  const body = rowsOf(page);
  await expect(body).toHaveCount(entries.length + 1);
  await expect(history(page).getByRole('columnheader')).toHaveCount(0);
  const [totals, first] = await Promise.all(
    [body.last(), body.first()].map((row) => row.boundingBox()),
  );
  expect(totals!.y).toBeLessThan(first!.y);
  const sums = await body.last().getByRole('cell').all();
  const ys = await Promise.all(
    sums.map(async (c) => (await c.boundingBox())!.y),
  );
  expect(new Set(ys).size).toBe(1);
  const dates = await history(page)
    .getByRole('cell')
    .filter({ has: page.locator('time') })
    .all();
  const widths = await Promise.all(
    dates.map(async (c) => (await c.boundingBox())!.width),
  );
  const days = new Set(
    ordered(entries).map((e) => `${isComing(e)}${isoDay(new Date(e.date))}`),
  );
  expect(widths.filter((w) => w > 1)).toHaveLength(days.size);
});

test('a failed load of the history shows its own error, keeps the focus and retries', async ({
  page,
}) => {
  const { student, month, entries } = await monthWith(page, withPayment);
  await page.route(historyCall, (route) => route.abort());
  await page.goto(`/alumnos/${student.id}?mes=${month}`);
  await expect(history(page).getByRole('alert')).toBeVisible();
  await page.unroute(historyCall);
  await history(page).getByRole('button', { name: 'Reintentar' }).click();
  await expect(rowsOf(page)).toHaveCount(entries.length + 1);
  await expect(history(page).getByRole('alert')).toHaveCount(0);
  await expect(history(page)).toBeFocused();
});
