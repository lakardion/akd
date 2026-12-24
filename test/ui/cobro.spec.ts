import { expect, test, type Page } from '@playwright/test';
import {
  day,
  fullName,
  hoursText,
  instant,
  isoDay,
  methodLabels,
  money,
  moneyText,
  thisMonth,
  type Method,
} from '../../src/format.ts';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  failOnPageFailures,
  themes,
} from './checks.ts';

const headers = { 'X-Requested-With': 'XMLHttpRequest' };
const debts = /students\.debts/;
const pay = /payments\.payDebtTotal/;
const quote = /payments\.quote/;
const create = /payments\.create/;
const undo = /payments\.undo/;

let isRefusing = false;
test.beforeEach(() => {
  isRefusing = false;
});
failOnPageFailures(
  (response) =>
    isRefusing &&
    [pay, create, undo].some((procedure) => procedure.test(response.url())),
);

const read = async (page: Page, proc: string, input?: object) => {
  const query = input
    ? `?input=${encodeURIComponent(JSON.stringify({ json: input }))}`
    : '';
  const response = await page.request.get(`/api/trpc/${proc}${query}`, {
    headers,
  });
  return (await response.json()).result.data.json;
};
const single = (page: Page, id: string) =>
  read(page, 'students.single', { id });
/** A refused call fails the test. */
const post = async (
  page: Page,
  proc: string,
  json: object,
  dates: string[] = [],
) => {
  const response = await page.request.post(`/api/trpc/${proc}`, {
    headers,
    data: {
      json,
      meta: { values: Object.fromEntries(dates.map((d) => [d, ['Date']])) },
    },
  });
  expect(response.ok()).toBe(true);
  return response;
};
/** Answers the calls of `procedure` with a refusal, in the form of the batch link and superjson. */
const refuse = (page: Page, procedure: RegExp, message: string) =>
  page.route(procedure, (route) =>
    route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          error: {
            json: {
              message,
              code: -32600,
              data: { code: 'BAD_REQUEST', httpStatus: 400 },
            },
          },
        },
      ]),
    }),
  );
/** The only payment of today, for a student who had none. */
async function todaysPayment(page: Page, studentId: string) {
  const history = await read(page, 'students.history', {
    studentId,
    month: thisMonth(),
  });
  return history.find(
    (entry: { type: string; date: string }) =>
      entry.type === 'payment' && isoDay(new Date(entry.date)) === isoDay(),
  );
}
/** The dialog names the amount, the person, the day and the method, then what comes back. */
async function expectUndoText(
  page: Page,
  student: { name: string; lastName: string },
  payment: {
    value: string;
    hours: string;
    date: string;
    paymentMethod: Method;
  },
  comesBack: string,
) {
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText(
    `¿Deshacer el cobro de ${moneyText(payment.value)}?`,
  );
  await expect(dialog).toContainText(
    `${fullName(student)}, ${day(new Date(payment.date))}, ${methodLabels[payment.paymentMethod].toLowerCase()}.`,
  );
  await expect(dialog).toContainText(comesBack);
  return dialog;
}
const payDebt = (page: Page, studentId: string) =>
  post(
    page,
    'payments.payDebtTotal',
    { studentId, date: new Date().toISOString(), paymentMethod: 'CASH' },
    ['date'],
  );
const sell = (page: Page, studentId: string, hourPackageId: string) =>
  post(
    page,
    'payments.create',
    {
      studentId,
      date: new Date().toISOString(),
      paymentMethod: 'CASH',
      purchase: { hourPackageId },
    },
    ['date'],
  );

/** The first package, and the first price per hour that is not free. */
async function prices(page: Page) {
  const [pack] = await read(page, 'rates.hourPackages');
  const rates = await read(page, 'rates.hourRates', { type: 'STUDENT' });
  const rate = rates.find((row: { rate: string }) => Number(row.rate) > 0);
  return { pack, rate };
}

/**
 * Each test that charges uses its student up, so this finds one at run time.
 * A student with no payment today has a unique label on the undo button.
 */
async function findStudent(page: Page, hasDebt: boolean) {
  const students = await read(page, 'students.list');
  for (const { id, debtHours } of students) {
    if (Number(debtHours) > 0 !== hasDebt) continue;
    const history = await read(page, 'students.history', {
      studentId: id,
      month: thisMonth(),
    });
    const today = history.some(
      (entry: { type: string; date: string }) =>
        entry.type === 'payment' && isoDay(new Date(entry.date)) === isoDay(),
    );
    if (!today) return id as string;
  }
  throw new Error('No student is left for this test.');
}

async function openSheet(page: Page, hasDebt = true) {
  const id = await findStudent(page, hasDebt);
  await page.goto(`/alumnos/${id}`);
  await page
    .getByRole('button', { name: hasDebt ? 'Cobrar deuda' : 'Registrar cobro' })
    .click();
  return { id, sheet: page.getByRole('dialog') };
}
const saveButton = (sheet: ReturnType<Page['getByRole']>) =>
  sheet.getByRole('button', { name: 'Registrar cobro' });

test('the sheet lists the debt, charges it and asks for the list once', async ({
  page,
}) => {
  let asked = 0;
  page.on('request', (request) => debts.test(request.url()) && asked++);
  const { id, sheet } = await openSheet(page);
  const rows = await read(page, 'students.debts', { studentId: id });
  const student = await single(page, id);
  await expect(sheet.getByRole('listitem')).toHaveCount(rows.length);
  await expect(
    sheet.getByRole('status').filter({ hasText: 'Total' }),
  ).toContainText(money(student.debtAmount));
  await saveButton(sheet).click();
  await expect(sheet).toBeHidden();
  await expect(
    page.getByText(
      `Cobraste ${moneyText(student.debtAmount)} a ${fullName(student)}.`,
    ),
  ).toBeVisible();
  expect(Number((await single(page, id)).debtHours)).toBe(0);
  expect(asked).toBe(1);
  await page
    .getByRole('button', {
      name: `Deshacer el cobro de ${moneyText(student.debtAmount)} del ${day(new Date())}`,
    })
    .click();
  const dialog = await expectUndoText(
    page,
    student,
    await todaysPayment(page, id),
    'Las clases que pagó se vuelven a deber.',
  );
  await dialog.getByRole('button', { name: 'Deshacer cobro' }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByText(`Deshiciste el cobro de ${moneyText(student.debtAmount)}.`),
  ).toBeVisible();
  const back = await single(page, id);
  expect(back.debtHours).toBe(student.debtHours);
  expect(back.debtAmount).toBe(student.debtAmount);
});

test('a package adds its hours, and the undo takes them out', async ({
  page,
}) => {
  let asked = 0;
  page.on('request', (request) => quote.test(request.url()) && asked++);
  const { pack } = await prices(page);
  const { id, sheet } = await openSheet(page, false);
  const before = await single(page, id);
  await expect(sheet).toContainText(
    `Tiene ${hoursText(before.balance)} a favor`,
  );
  await sheet.getByRole('radio', { name: pack.description }).click();
  const total = sheet.getByRole('status').filter({ hasText: 'Total' });
  await expect(total).toContainText(money(pack.totalValue));
  await expect(total).toContainText(
    `Queda con ${hoursText(Number(before.balance) + Number(pack.packHours))} a favor`,
  );
  await saveButton(sheet).click();
  await expect(sheet).toBeHidden();
  await expect(
    page.getByText(
      `Cobraste ${moneyText(pack.totalValue)} a ${fullName(before)}.`,
    ),
  ).toBeVisible();
  expect(Number((await single(page, id)).balance)).toBe(
    Number(before.balance) + Number(pack.packHours),
  );
  expect(asked).toBe(1);
  await page
    .getByRole('button', {
      name: `Deshacer el cobro de ${moneyText(pack.totalValue)} del ${day(new Date())}`,
    })
    .click();
  const dialog = await expectUndoText(
    page,
    before,
    await todaysPayment(page, id),
    `${hoursText(pack.packHours)} salen de las horas a favor.`,
  );
  await dialog.getByRole('button', { name: 'Deshacer cobro' }).click();
  await expect(dialog).toBeHidden();
  expect(Number((await single(page, id)).balance)).toBe(Number(before.balance));
});

test('at 375 px the hours field stays above the footer', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { rate } = await prices(page);
  const { sheet } = await openSheet(page, false);
  const field = sheet.getByRole('textbox', { name: 'Cantidad de horas' });
  const total = sheet.getByRole('status').filter({ hasText: 'Total' });
  const isAboveFooter = async () => {
    const box = (await field.boundingBox())!;
    const footer = (await total.boundingBox())!;
    return box.y + box.height <= footer.y;
  };
  await sheet.getByRole('radio', { name: rate.description }).click();
  await expect(field).toBeInViewport({ ratio: 1 });
  await expect.poll(isAboveFooter).toBe(true);
  await field.fill('1,5');
  await expect(total).toContainText(money(Number(rate.rate) * 1.5));
  await expect(field).toBeInViewport({ ratio: 1 });
  await expect.poll(isAboveFooter).toBe(true);
});

test.describe('in Tokyo', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });

  test('hours with a comma are stored on the Argentine day', async ({
    page,
  }) => {
    const { rate } = await prices(page);
    const { id, sheet } = await openSheet(page, false);
    await sheet.getByRole('radio', { name: rate.description }).click();
    await sheet.getByRole('textbox', { name: 'Cantidad de horas' }).fill('1,5');
    await expect(sheet.getByRole('status')).toContainText(
      money(Number(rate.rate) * 1.5),
    );
    await saveButton(sheet).click();
    await expect(sheet).toBeHidden();
    const history = await read(page, 'students.history', {
      studentId: id,
      month: thisMonth(),
    });
    const payment = history.find(
      (entry: { type: string; hours: string }) =>
        entry.type === 'payment' && entry.hours === '1.50',
    );
    expect(payment.date).toBe(instant(isoDay()).toISOString());
    await post(page, 'payments.undo', { id: payment.id });
  });
});

test('a failed quote turns the save off and "Reintentar" turns it on', async ({
  page,
}) => {
  const { pack } = await prices(page);
  const { sheet } = await openSheet(page, false);
  await page.route(quote, (route) => route.abort());
  await sheet.getByRole('radio', { name: pack.description }).click();
  await expect(sheet.getByRole('button', { name: 'Reintentar' })).toBeVisible();
  await expect(saveButton(sheet)).toBeDisabled();
  await expect(sheet.getByRole('button', { name: 'Cancelar' })).toBeEnabled();
  await page.unroute(quote);
  await sheet.getByRole('button', { name: 'Reintentar' }).click();
  await expect(saveButton(sheet)).toBeEnabled();
});

test('a refused sale keeps the fields', async ({ page }) => {
  const { rate } = await prices(page);
  const { sheet } = await openSheet(page, false);
  const hoursField = sheet.getByRole('textbox', { name: 'Cantidad de horas' });
  await sheet.getByRole('radio', { name: rate.description }).click();
  await hoursField.fill('1,5');
  await sheet.getByRole('radio', { name: 'Transferencia' }).click();
  await expect(sheet.getByRole('status')).toContainText(
    money(Number(rate.rate) * 1.5),
  );
  await refuse(page, create, 'El precio ya no existe.');
  isRefusing = true;
  await saveButton(sheet).click();
  await expect(sheet.getByRole('alert')).toContainText(
    'El precio ya no existe.',
  );
  await expect(
    sheet.getByRole('radio', { name: rate.description }),
  ).toBeChecked();
  await expect(hoursField).toHaveValue('1,5');
  await expect(
    sheet.getByRole('radio', { name: 'Transferencia' }),
  ).toBeChecked();
});

test('a refused undo shows its reason and keeps the dialog', async ({
  page,
}) => {
  const { pack } = await prices(page);
  const id = await findStudent(page, false);
  await sell(page, id, pack.id);
  await page.goto(`/alumnos/${id}`);
  await page
    .getByRole('button', {
      name: `Deshacer el cobro de ${moneyText(pack.totalValue)} del ${day(new Date())}`,
    })
    .click();
  const dialog = page.getByRole('alertdialog');
  await refuse(page, undo, 'El cobro ya no existe.');
  isRefusing = true;
  await dialog.getByRole('button', { name: 'Deshacer cobro' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'El cobro ya no existe.',
  );
  await expect(dialog).toBeVisible();
  await page.unroute(undo);
  isRefusing = false;
  await dialog.getByRole('button', { name: 'Deshacer cobro' }).click();
  await expect(dialog).toBeHidden();
});

test('a first save shows what is missing and focuses the first', async ({
  page,
}) => {
  let sent = 0;
  page.on('request', (request) => create.test(request.url()) && sent++);
  const { pack, rate } = await prices(page);
  const { sheet } = await openSheet(page, false);
  await saveButton(sheet).click();
  await expect(
    sheet.getByText('Elegí un paquete o un precio por hora.'),
  ).toBeVisible();
  await expect(
    sheet.getByRole('radio', { name: pack.description }),
  ).toBeFocused();
  await sheet.getByRole('radio', { name: rate.description }).click();
  await saveButton(sheet).click();
  await expect(sheet.getByText('Escribí la cantidad de horas.')).toBeVisible();
  await expect(
    sheet.getByRole('textbox', { name: 'Cantidad de horas' }),
  ).toBeFocused();
  expect(sent).toBe(0);
});

test('a failed list turns the save off and "Reintentar" turns it on', async ({
  page,
}) => {
  await page.route(debts, (route) => route.abort());
  const { sheet } = await openSheet(page);
  await expect(sheet.getByRole('button', { name: 'Reintentar' })).toBeVisible();
  await expect(saveButton(sheet)).toBeDisabled();
  await expect(sheet.getByRole('button', { name: 'Cancelar' })).toBeEnabled();
  await page.unroute(debts);
  await sheet.getByRole('button', { name: 'Reintentar' }).click();
  await expect(saveButton(sheet)).toBeEnabled();
});

test('a refused save keeps the fields', async ({ page }) => {
  const { id, sheet } = await openSheet(page);
  await sheet.getByRole('radio', { name: 'Transferencia' }).click();
  await expect(saveButton(sheet)).toBeEnabled();
  await payDebt(page, id);
  isRefusing = true;
  await saveButton(sheet).click();
  await expect(sheet.getByRole('alert')).toContainText('no tiene deudas');
  await expect(
    sheet.getByRole('radio', { name: 'Transferencia' }),
  ).toBeChecked();
});

test('a missing day sends nothing and gets the focus', async ({ page }) => {
  let sent = 0;
  page.on('request', (request) => pay.test(request.url()) && sent++);
  const { sheet } = await openSheet(page);
  await expect(saveButton(sheet)).toBeEnabled();
  const day = sheet.getByRole('textbox', { name: 'Fecha' });
  await day.fill('');
  await saveButton(sheet).click();
  await expect(sheet.getByText('Elegí una fecha.')).toBeVisible();
  await expect(day).toBeFocused();
  expect(sent).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.getByText('¿Descartar los cambios?')).toBeVisible();
});

test('Escape asks after a change, and a new opening has fresh fields', async ({
  page,
}) => {
  const { sheet } = await openSheet(page);
  const transfer = sheet.getByRole('radio', { name: 'Transferencia' });
  await transfer.click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Seguir editando' }).click();
  await expect(transfer).toBeChecked();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Descartar cambios' }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole('button', { name: 'Cobrar deuda' }).click();
  await expect(sheet.getByRole('radio', { name: 'Efectivo' })).toBeChecked();
});

for (const colorScheme of themes)
  test(`the sheets and the undo pass axe and fit 320 px, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const { pack, rate } = await prices(page);
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 700 });
      const { sheet } = await openSheet(page);
      await expect(saveButton(sheet)).toBeEnabled();
      await expectAccessible(page, '[role=dialog]');
      await expectNoSidewaysScroll(page);
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();

      const { sheet: hoursSheet } = await openSheet(page, false);
      await hoursSheet.getByRole('radio', { name: rate.description }).click();
      await hoursSheet
        .getByRole('textbox', { name: 'Cantidad de horas' })
        .fill('2');
      await expect(hoursSheet.getByRole('status')).toContainText(
        money(Number(rate.rate) * 2),
      );
      await expectAccessible(page, '[role=dialog]');
      await expectNoSidewaysScroll(page);

      const id = await findStudent(page, false);
      await sell(page, id, pack.id);
      await page.goto(`/alumnos/${id}`);
      await page
        .getByRole('button', {
          name: `Deshacer el cobro de ${moneyText(pack.totalValue)} del ${day(new Date())}`,
        })
        .click();
      const dialog = page.getByRole('alertdialog');
      await expect(dialog).toBeVisible();
      await expectAccessible(page, '[role=alertdialog]');
      await expectNoSidewaysScroll(page);
      await dialog.getByRole('button', { name: 'Deshacer cobro' }).click();
      await expect(dialog).toBeHidden();
    }
  });
