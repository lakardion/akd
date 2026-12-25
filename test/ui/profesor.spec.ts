import { expect, test, type Page } from '@playwright/test';
import type { Teacher } from '../../src/components/teacher-actions.tsx';
import {
  addMonths,
  day,
  fullName,
  hoursText,
  isoDay,
  methodLabels,
  money,
  moneyText,
  monthName,
  thisMonth,
  times,
} from '../../src/format.ts';
import { answer, makeStudent, makeTeacher, post, read } from './api.ts';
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
  (response) => isRefusing && /teachers\.single/.test(response.url()),
);

const list = (page: Page): Promise<Teacher[]> => read(page, 'teachers.list');
const paneOf = (page: Page) => page.locator('[data-slot=person-pane]');
const cents = (amount: string) => Math.round(Number(amount) * 100);
type Next = {
  date: string;
  hours: string;
  students: { name: string; lastName: string }[];
};
const nextRegion = (page: Page) =>
  paneOf(page).getByRole('region', { name: 'Próximas clases' });

test('the given and the coming amounts add up to the unpaid classes', async ({
  page,
}) => {
  const teacher = (await list(page)).find(
    (t) => Number(t.givenAmount) > 0 && Number(t.comingAmount) > 0,
  )!;
  const unpaid: { total: string }[] = await read(page, 'classSessions.unpaid', {
    teacherId: teacher.id,
  });
  expect(unpaid.reduce((sum, c) => sum + cents(c.total), 0)).toBe(
    cents(teacher.givenAmount) + cents(teacher.comingAmount),
  );
  await page.goto(`/profesores/${teacher.id}`);
  const pane = paneOf(page);
  const amounts = pane.locator('dd');
  await expect(amounts.nth(0)).toHaveText(money(teacher.givenAmount));
  await expect(amounts.nth(1)).toHaveText(money(teacher.comingAmount));
});

test('"Registrar pago" is a link to the payment page, and an inactive teacher with only coming classes can be paid', async ({
  page,
}) => {
  const teacher = (await list(page)).find((t) => t.givenClasses > 0)!;
  await page.goto(`/profesores/${teacher.id}`);
  const pane = paneOf(page);
  await pane.getByRole('link', { name: 'Registrar pago' }).click();
  await expect(page).toHaveURL(`/profesores/${teacher.id}/pago`);
  await page.goBack();

  const coming = {
    ...teacher,
    isActive: false,
    givenClasses: 0,
    givenAmount: '0.00',
    comingClasses: 1,
    comingAmount: '10.00',
    unpaidSince: null,
  };
  await answer(page, 'teachers.single', coming);
  await page.reload();
  const pay = pane.getByRole('link', { name: 'Registrar pago' });
  const add = pane.getByRole('button', { name: 'Agregar clase' });
  await expect(pay).toBeVisible();
  await expect(add).toBeDisabled();
  for (const size of [
    { width: 1440, height: 900 },
    { width: 320, height: 700 },
  ]) {
    await page.setViewportSize(size);
    const [a, b] = [await pay.boundingBox(), await add.boundingBox()];
    expect(a!.y).toBe(b!.y);
    expect(a!.height).toBe(b!.height);
    /** Both grow, so together they fill the bar between its paddings. */
    const bar = await pay.locator('..').evaluate((el) => {
      const { paddingLeft, paddingRight } = getComputedStyle(el);
      return (
        el.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
      );
    });
    expect(Math.abs(b!.x + b!.width - a!.x - bar)).toBeLessThan(1);
    expect(b!.x - a!.x - a!.width).toBe(8);
    expect(a!.width).toBeGreaterThan(bar / 2 - 20);
  }
});

test('on a phone an inactive teacher shows both reasons below the buttons', async ({
  page,
}) => {
  const { id } = await makeTeacher(page);
  await post(page, 'teachers.active', { id, isActive: false });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`/profesores/${id}`);
  const pane = paneOf(page);
  const pay = pane.getByRole('button', { name: 'Registrar pago' });
  const add = pane.getByRole('button', { name: 'Agregar clase' });
  await expect(pay).toBeDisabled();
  await expect(pay).toHaveAccessibleDescription('No tiene clases sin pagar.');
  await expect(add).toBeDisabled();
  await expect(add).toHaveAccessibleDescription(
    'Para agregar una clase, primero activá al profesor.',
  );
  await expect(pane.getByText('Inactivo', { exact: true })).toBeVisible();
  expect((await pay.boundingBox())!.y).toBe((await add.boundingBox())!.y);

  const previous = page
    .locator('#historial')
    .getByRole('button', { name: 'Mes anterior' });
  await expect(previous).toBeVisible();
  await page.locator('#historial').evaluate((history) => {
    history.style.minHeight = '3000px';
  });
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
  const bar = (await pay.locator('..').boundingBox())!;
  expect((await previous.boundingBox())!.y).toBeGreaterThanOrEqual(
    bar.y + bar.height,
  );
});

test('the next classes equal the API, with the students, and say when there are none', async ({
  page,
}) => {
  let found: { id: string; rows: Next[] } | undefined;
  for (const teacher of await list(page)) {
    const rows: Next[] = await read(page, 'classSessions.next', {
      teacherId: teacher.id,
    });
    if (rows.some((row) => row.students.length)) {
      found = { id: teacher.id, rows };
      break;
    }
  }
  const { id, rows } = found!;
  await page.goto(`/profesores/${id}`);
  const items = nextRegion(page).getByRole('listitem');
  await expect(items).toHaveCount(rows.length);
  for (const [index, row] of rows.entries()) {
    const date = new Date(row.date);
    await expect(items.nth(index)).toContainText(
      `${day(date)}${times(date, row.hours)}${row.students.map(fullName).join(', ')}`,
    );
  }

  await answer(
    page,
    'classSessions.next',
    rows.map((row) => ({ ...row, students: [] })),
    rows.map((_, index) => `${index}.date`),
  );
  await page.reload();
  await expect(items).toHaveCount(rows.length);
  await expect(nextRegion(page).getByText('Sin alumnos')).toHaveCount(
    rows.length,
  );
});

test('a bad address and an unknown teacher say that it does not exist', async ({
  page,
}) => {
  isRefusing = true;
  for (const id of ['zzz', '00000000-0000-4000-8000-000000000000']) {
    await page.goto(`/profesores/${id}`);
    await expect(page.getByText('El profesor no existe.')).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Ver profesores' }),
    ).toBeVisible();
  }
});

test('the menu edits and deletes, and has no payment', async ({ page }) => {
  const { id, label, lastName } = await makeTeacher(page);
  await page.goto(`/profesores/${id}`);
  const heading = paneOf(page).getByRole('heading', { level: 1 });
  await page.getByRole('button', { name: `Acciones de ${label}` }).click();
  await expect(
    page.getByRole('menuitem', { name: 'Registrar pago' }),
  ).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('textbox', { name: 'Nombre' }).fill('Cambio');
  await sheet.getByRole('button', { name: 'Guardar profesor' }).click();
  await expect(sheet).toBeHidden();
  await expect(heading).toHaveText(`${lastName} Cambio`);

  let asked = 0;
  page.on('request', (request) => {
    if (/teachers\.single/.test(request.url())) asked++;
  });
  await page
    .getByRole('button', { name: `Acciones de ${lastName} Cambio` })
    .click();
  await page.getByRole('menuitem', { name: 'Eliminar' }).click();
  asked = 0;
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Eliminar profesor' })
    .click();
  await expect(page).toHaveURL(/\/profesores$/);
  expect(asked).toBe(0);
});

test('a failed refresh keeps the amount with the error above it', async ({
  page,
}) => {
  const teacher = (await list(page)).find((t) => Number(t.givenAmount) > 0)!;
  await page.goto(`/profesores/${teacher.id}`);
  const pane = paneOf(page);
  const account = pane.locator('div:has(> dl)');
  await expect(pane.getByText(money(teacher.givenAmount))).toBeVisible();
  await page.route(/teachers\.single/, (route) => route.abort());
  await page.evaluate(() =>
    window.dispatchEvent(new Event('visibilitychange')),
  );
  await expect(account.getByRole('alert')).toBeVisible();
  await expect(pane.getByText(money(teacher.givenAmount))).toBeVisible();
  await page.unroute(/teachers\.single/);
  await account.getByRole('button', { name: 'Reintentar' }).click();
  await expect(account.getByRole('alert')).toHaveCount(0);
});

const history = (page: Page) => page.locator('#historial');
const rowsOf = (page: Page) =>
  history(page)
    .getByRole('row')
    .filter({ has: page.getByRole('cell') });

type Entry = {
  id: string;
  type: 'payment' | 'class';
  date: string;
  hours?: string;
  total?: string;
  value?: string;
  paymentMethod?: keyof typeof methodLabels;
  classCount?: number;
  isGiven?: boolean;
  isPaid?: boolean;
  students?: { name: string; lastName: string }[];
};
const isComing = (e: Entry) => e.type === 'class' && !e.isGiven;
/** The order of the rows: the coming classes first, then the rest, each newest first. */
const ordered = (rows: Entry[]) => [
  ...rows.filter(isComing),
  ...rows.filter((e) => !isComing(e)),
];
const historyOf = (page: Page, teacherId: string, month: string) =>
  read(page, 'teachers.history', { teacherId, month }) as Promise<Entry[]>;
/** The first teacher and month of the last 3 whose history fits. */
const monthWith = async (page: Page, fits: (rows: Entry[]) => boolean) => {
  for (const teacher of await list(page))
    for (const back of [0, 1, 2]) {
      const month = addMonths(thisMonth(), -back);
      const entries = await historyOf(page, teacher.id, month);
      if (fits(entries)) return { teacher, month, entries };
    }
  throw new Error('No month fits');
};
const withBoth = (rows: Entry[]) =>
  rows.some((e) => e.type === 'payment') &&
  rows.some((e) => e.type === 'class');
const sumOf = (rows: Entry[], type: Entry['type']) =>
  rows
    .filter((e) => e.type === type)
    .reduce((n, e) => n + cents(type === 'class' ? e.total! : e.value!), 0);

test('a month shows its entries in order, with the totals of the API', async ({
  page,
}) => {
  const { teacher, month, entries } = await monthWith(page, withBoth);
  await page.goto(`/profesores/${teacher.id}?mes=${month}`);
  const rows = rowsOf(page);
  await expect(rows).toHaveCount(entries.length + 1);
  await expect(history(page).getByRole('columnheader')).toHaveText([
    'Fecha',
    'Detalle',
    'Ganó',
    'Se le pagó',
  ]);
  for (const [i, e] of ordered(entries).entries()) {
    const cells = rows.nth(i).getByRole('cell');
    const exact = (cell: number, text: string) =>
      expect(cells.nth(cell).getByText(text, { exact: true })).toBeVisible();
    await expect(cells.nth(0)).toHaveText(day(new Date(e.date)));
    if (e.type === 'payment') {
      await expect(cells.nth(1).getByRole('strong')).toHaveText('Pago');
      await expect(cells.nth(1)).toContainText(
        `${methodLabels[e.paymentMethod!]} · ${e.classCount} ${e.classCount === 1 ? 'clase' : 'clases'}`,
      );
      await expect(
        cells.nth(1).getByRole('button', { name: /^Deshacer el pago/ }),
      ).toBeVisible();
      await expect(cells.nth(2)).toBeEmpty();
      await exact(3, money(e.value!));
    } else {
      const date = new Date(e.date);
      await expect(cells.nth(1)).toContainText(
        `${e.students!.length ? e.students!.map(fullName).join(', ') : 'Clase sin alumnos'}${times(date, e.hours!)} · ${hoursText(e.hours!)}`,
      );
      await exact(2, money(e.total!));
      await expect(cells.nth(3)).toBeEmpty();
    }
  }
  const total = rows.last();
  await expect(total.getByRole('rowheader')).toHaveText('Total del mes');
  await expect(total.getByRole('cell')).toHaveText([
    '',
    `Ganó ${money(sumOf(entries, 'class') / 100)}`,
    `Se le pagó ${money(sumOf(entries, 'payment') / 100)}`,
  ]);
});

test('a class shows if it is paid only when it has students, under its group', async ({
  page,
}) => {
  const student = { id: 's', name: 'Ana', lastName: 'Paz' };
  const lesson = { type: 'class', hours: '1.00', total: '1000.00' } as const;
  const entries = [
    {
      ...lesson,
      id: 'a',
      date: '2099-01-15T22:00:00.000Z',
      isGiven: false,
      isPaid: true,
      students: [student],
    },
    {
      ...lesson,
      id: 'b',
      date: '2099-01-14T22:00:00.000Z',
      isGiven: false,
      isPaid: false,
      students: [student],
    },
    {
      ...lesson,
      id: 'c',
      date: '2020-01-10T22:00:00.000Z',
      isGiven: true,
      isPaid: false,
      students: [student],
    },
    {
      ...lesson,
      id: 'd',
      date: '2020-01-09T22:00:00.000Z',
      total: '0.00',
      isGiven: true,
      isPaid: false,
      students: [],
    },
  ];
  await answer(
    page,
    'teachers.history',
    entries,
    entries.map((_, i) => `${i}.date`),
  );
  await page.goto(`/profesores/${(await list(page))[0]!.id}`);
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
  await expect(rowsIn(0)).toHaveCount(2);
  await expect(rowsIn(0).nth(0)).toContainText('Pagada');
  await expect(rowsIn(0).nth(0)).not.toContainText('Sin pagar');
  await expect(rowsIn(0).nth(0).getByRole('strong')).toHaveCount(0);
  await expect(rowsIn(0).nth(1).getByRole('strong')).toHaveText('Sin pagar');
  await expect(rowsIn(1)).toHaveCount(2);
  await expect(rowsIn(1).nth(0).getByRole('strong')).toHaveText('Sin pagar');
  const empty = rowsIn(1).nth(1);
  await expect(empty).toContainText('Clase sin alumnos');
  await expect(empty).toContainText(money(0));
  await expect(empty).not.toContainText('Sin pagar');
  await expect(empty).not.toContainText('Pagada');
});

test('a month has its own address, "Back" returns, and a month button keeps its place on a phone', async ({
  page,
}) => {
  const { id } = await makeTeacher(page);
  const status = history(page)
    .getByRole('group', { name: 'Mes' })
    .getByRole('status');
  const previous = addMonths(thisMonth(), -1);
  await page.goto(`/profesores/${id}`);
  await expect(
    history(page).getByText(`No hay movimientos en ${monthName(thisMonth())}.`),
  ).toBeVisible();
  await history(page).getByRole('button', { name: 'Mes anterior' }).click();
  await expect(status).toHaveText(monthName(previous));
  expect(new URL(page.url()).searchParams.get('mes')).toBe(previous);
  await page.goBack();
  await expect(status).toHaveText(monthName(thisMonth()));
  expect(new URL(page.url()).search).toBe('');
  await page.goto(`/profesores/${id}?mes=2026-13`);
  await expect(status).toHaveText(monthName(thisMonth()));
  await history(page).getByRole('button', { name: 'Mes anterior' }).click();
  await expect(status).toHaveText(monthName(previous));
  await history(page).getByRole('button', { name: 'Este mes' }).click();
  await expect(status).toHaveText(monthName(thisMonth()));
  expect(new URL(page.url()).search).toBe('');

  const coming = (await list(page)).find((t) => t.comingClasses > 0)!;
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto(`/profesores/${coming.id}`);
  await expect(nextRegion(page).getByRole('listitem').first()).toBeVisible();
  await expect(history(page).getByText('Cargando')).toHaveCount(0);
  await nextRegion(page).getByRole('link', { name: 'Ir al historial' }).click();
  const button = history(page).getByRole('button', { name: 'Mes anterior' });
  const before = (await button.boundingBox())!.y;
  await button.click();
  await expect(status).toHaveText(monthName(previous));
  expect((await button.boundingBox())!.y).toBe(before);
});

test('undoing a payment brings its classes back to "Por pagar"', async ({
  page,
}) => {
  const teacher = await makeTeacher(page);
  const student = await makeStudent(page);
  const rates = async (type: string) =>
    (await read(page, 'rates.hourRates', { type })).find(
      (row: { rate: string }) => Number(row.rate) > 0,
    );
  const date = new Date(Date.now() - 2 * 3_600_000);
  const created = await post(
    page,
    'classSessions.create',
    {
      date: date.toISOString(),
      hours: '1',
      teacherId: teacher.id,
      teacherRateId: (await rates('TEACHER')).id,
      students: [{ studentId: student.id, rate: '1000.00' }],
    },
    ['date'],
  );
  const { id: classId } = (await created.json()).result.data.json;
  await post(
    page,
    'teacherPayments.create',
    {
      teacherId: teacher.id,
      classSessionIds: [classId],
      date: date.toISOString(),
      paymentMethod: 'TRANSFER',
    },
    ['date'],
  );
  const month = isoDay(date).slice(0, 7);
  const entries = await historyOf(page, teacher.id, month);
  const payment = entries.find((e) => e.type === 'payment')!;
  const lesson = entries.find((e) => e.type === 'class')!;
  await page.goto(`/profesores/${teacher.id}?mes=${month}`);
  const rows = rowsOf(page);
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: 'Pago' }).first()).toContainText(
    '1 clase',
  );
  await history(page)
    .getByRole('button', {
      name: `Deshacer el pago de ${moneyText(payment.value!)} del ${day(date)}`,
    })
    .click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText(moneyText(payment.value!));
  await expect(dialog).toContainText(fullName(teacher));
  await expect(dialog).toContainText(day(date));
  await expect(dialog).toContainText('Su clase');
  await expectAccessible(page, '[role=alertdialog]');
  await expectNoSidewaysScroll(page);
  await dialog.getByRole('button', { name: 'Deshacer pago' }).click();
  await expect(dialog).toBeHidden();
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Sin pagar');
  await expect(paneOf(page).locator('dd').nth(0)).toHaveText(
    money(lesson.total!),
  );
  await expect(page.locator('#historial:focus-within')).toHaveCount(1);
});

test('on a phone two long totals take two lines', async ({ page }) => {
  const big = '98765432.10';
  const entries = [
    {
      type: 'class',
      id: 'a',
      date: '2020-01-10T22:00:00.000Z',
      hours: '1.00',
      total: big,
      isGiven: true,
      isPaid: false,
      students: [{ id: 's', name: 'Ana', lastName: 'Paz' }],
    },
    {
      type: 'payment',
      id: 'b',
      date: '2020-01-12T15:00:00.000Z',
      value: big,
      paymentMethod: 'CASH',
      classCount: 3,
    },
  ];
  await answer(page, 'teachers.history', entries, ['0.date', '1.date']);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`/profesores/${(await list(page))[0]!.id}`);
  const rows = rowsOf(page);
  await expect(rows).toHaveCount(3);
  await history(page)
    .getByRole('button', { name: /^Deshacer el pago/ })
    .click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText(
    `Sus ${entries[1]!.classCount} clases se vuelven a deber y se pueden cambiar.`,
  );
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toBeHidden();
  const sums = await rows.last().getByRole('cell').all();
  expect(sums).toHaveLength(2);
  const ys = await Promise.all(
    sums.map(async (c) => (await c.boundingBox())!.y),
  );
  expect(new Set(ys).size).toBe(2);
  await expectNoSidewaysScroll(page);
});

for (const colorScheme of themes)
  test(`the page passes axe and fits 320 px, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const withClasses = (await list(page)).find(
      (t) => t.givenClasses > 0 && t.comingClasses > 0,
    )!;
    const long = { name: 'Prueba', lastName: `Larga${'x'.repeat(50)}` };
    const created = await post(page, 'teachers.create', long);
    const { id } = (await created.json()).result.data.json;
    const inactive = await makeTeacher(page);
    await post(page, 'teachers.active', { id: inactive.id, isActive: false });
    const paid = await monthWith(page, withBoth);
    for (const size of [
      { width: 1440, height: 900 },
      { width: 320, height: 700 },
    ]) {
      await page.setViewportSize(size);
      for (const [path, label, rows] of [
        [withClasses.id, fullName(withClasses)],
        [id, fullName(long)],
        [inactive.id, inactive.label],
        [
          `${paid.teacher.id}?mes=${paid.month}`,
          fullName(paid.teacher),
          paid.entries.length + 1,
        ],
      ] as const) {
        await page.goto(`/profesores/${path}`);
        await expect(
          paneOf(page).getByRole('heading', { level: 1 }),
        ).toHaveText(label);
        await expect(
          page.getByRole('status').filter({ hasText: 'Cargando' }),
        ).toHaveCount(0);
        if (rows) await expect(rowsOf(page)).toHaveCount(rows);
        await expectAccessible(page);
        await expectNoSidewaysScroll(page);
      }
    }
  });
