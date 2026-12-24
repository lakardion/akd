import { expect, test, type Page } from '@playwright/test';
import { fullName, money, moneyText } from '../../src/format.ts';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  failOnPageFailures,
  themes,
} from './checks.ts';

const headers = { 'X-Requested-With': 'XMLHttpRequest' };
const debts = /students\.debts/;
const pay = /payments\.payDebtTotal/;

let isRefusing = false;
test.beforeEach(() => {
  isRefusing = false;
});
failOnPageFailures((response) => isRefusing && pay.test(response.url()));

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
const payDebt = (page: Page, studentId: string) =>
  page.request.post('/api/trpc/payments.payDebtTotal', {
    headers,
    data: {
      json: {
        studentId,
        date: new Date().toISOString(),
        paymentMethod: 'CASH',
      },
      meta: { values: { date: ['Date'] } },
    },
  });

/** Each test that pays a debt uses its student up, so this finds one at run time. */
async function openSheet(page: Page) {
  const students = await read(page, 'students.list');
  const { id } = students.find(
    (s: { debtHours: string }) => Number(s.debtHours) > 0,
  );
  await page.goto(`/alumnos/${id}`);
  await page.getByRole('button', { name: 'Cobrar deuda' }).click();
  return { id: id as string, sheet: page.getByRole('dialog') };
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
  test(`the sheet passes axe and fits 320 px, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 700 });
      const { sheet } = await openSheet(page);
      await expect(saveButton(sheet)).toBeEnabled();
      await expectAccessible(page, '[role=dialog]');
      await expectNoSidewaysScroll(page);
    }
  });
