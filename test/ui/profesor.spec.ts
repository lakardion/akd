import { expect, test, type Page } from '@playwright/test';
import type { Teacher } from '../../src/components/teacher-actions.tsx';
import { day, fullName, money, times } from '../../src/format.ts';
import { answer, makeTeacher, post, read } from './api.ts';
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

test('"Registrar pago" opens the payment, and an inactive teacher with only coming classes can be paid', async ({
  page,
}) => {
  const teacher = (await list(page)).find((t) => t.givenClasses > 0)!;
  await page.goto(`/profesores/${teacher.id}`);
  const pane = paneOf(page);
  await pane.getByRole('button', { name: 'Registrar pago' }).click();
  const dialog = page.getByRole('dialog', { name: 'Registrar pago' });
  await expect(dialog.getByRole('checkbox').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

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
  await expect(
    pane.getByRole('button', { name: 'Registrar pago' }),
  ).toBeEnabled();
  await expect(
    pane.getByRole('button', { name: 'Agregar clase' }),
  ).toBeDisabled();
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

for (const colorScheme of themes)
  test(`the pane passes axe and fits 320 px, ${colorScheme}`, async ({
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
    for (const size of [
      { width: 1440, height: 900 },
      { width: 320, height: 700 },
    ]) {
      await page.setViewportSize(size);
      for (const [teacher, label] of [
        [withClasses.id, fullName(withClasses)],
        [id, fullName(long)],
        [inactive.id, inactive.label],
      ] as const) {
        await page.goto(`/profesores/${teacher}`);
        await expect(
          paneOf(page).getByRole('heading', { level: 1 }),
        ).toHaveText(label);
        await expect(
          page.getByRole('status').filter({ hasText: 'Cargando' }),
        ).toHaveCount(0);
        await expectAccessible(page, '[data-slot=person-pane]');
        await expectNoSidewaysScroll(page);
      }
    }
  });
