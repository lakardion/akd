import { expect, test, type Page } from '@playwright/test';
import type { Teacher } from '../../src/components/teacher-actions.tsx';
import { fullName, money } from '../../src/format.ts';
import { answer, makeTeacher, post, read, refuse } from './api.ts';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  failOnPageFailures,
  themes,
} from './checks.ts';

const create = /teachers\.create/;

let isRefusing = false;
test.beforeEach(() => {
  isRefusing = false;
});
failOnPageFailures((response) => isRefusing && create.test(response.url()));

const list = (page: Page): Promise<Teacher[]> => read(page, 'teachers.list');
const single = (page: Page, id: string): Promise<Teacher> =>
  read(page, 'teachers.single', { id });
const rowOf = (page: Page, label: string) =>
  page.getByRole('row').filter({
    has: page.getByRole('link', { name: label, exact: true }),
  });
const listOf = (page: Page) =>
  page.getByRole('region', { name: 'Lista de profesores' });
const rowsOf = (page: Page) => listOf(page).locator('tbody').getByRole('row');
const rowOfId = (page: Page, id: string) =>
  rowsOf(page).filter({ has: page.locator(`a[href="/profesores/${id}"]`) });
/** The address of the first link of each row. */
const idsOf = (page: Page) =>
  rowsOf(page).evaluateAll((rows) =>
    rows.map((row) => row.querySelector('a')!.getAttribute('href')),
  );
const listCall = /teachers\.list/;
/** The rule of "Pagar": the teacher is owed for a class, given or coming. */
const hasUnpaid = (teacher: Teacher) =>
  teacher.givenClasses + teacher.comingClasses > 0;
/** The letter of a surname, with no accent and in uppercase. */
const letterOf = (lastName: string) =>
  lastName.normalize('NFD').trim()[0]!.toUpperCase();
const classesText = (amount: string, classes: number) =>
  `${money(amount)} ${classes === 1 ? '1 clase' : `${classes} clases`}`;
const menuOf = (page: Page, label: string) =>
  page.getByRole('button', { name: `Acciones de ${label}` });

async function chooseAction(page: Page, label: string, action: string) {
  await page.goto('/profesores');
  await menuOf(page, label).click();
  await page.getByRole('menuitem', { name: action }).click();
}

test('a deactivated teacher comes back with "Deshacer"', async ({ page }) => {
  const { id, label } = await makeTeacher(page);
  await chooseAction(page, label, 'Desactivar');
  await expect(page.getByText(`Desactivaste a ${label}.`)).toBeVisible();
  await expect(rowOf(page, label)).toContainText('Inactivo');
  expect((await single(page, id)).isActive).toBe(false);
  await page.getByRole('button', { name: 'Deshacer', exact: true }).click();
  await expect(rowOf(page, label)).not.toContainText('Inactivo');
  expect((await single(page, id)).isActive).toBe(true);
});

test('the delete dialog names the teacher, and a used teacher stays inactive', async ({
  page,
}) => {
  const { id, label } = await makeTeacher(page);
  await chooseAction(page, label, 'Eliminar');
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText(`¿Eliminar a ${label}?`);
  await expect(dialog.locator('s')).toHaveText(label);
  await dialog.getByRole('button', { name: 'Eliminar profesor' }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByText(`${label} ya no está entre los profesores activos.`),
  ).toBeVisible();
  await expect(rowOf(page, label)).toHaveCount(0);
  await expect(listOf(page)).toBeFocused();
  expect((await list(page)).some((teacher) => teacher.id === id)).toBe(false);

  const teachers = await list(page);
  const used = teachers.find(
    (teacher) =>
      teacher.isActive &&
      Number(teacher.givenClasses) > 0 &&
      teachers.filter((other) => fullName(other) === fullName(teacher))
        .length === 1,
  )!;
  await chooseAction(page, fullName(used), 'Eliminar');
  await dialog.getByRole('button', { name: 'Eliminar profesor' }).click();
  await expect(dialog).toBeHidden();
  await expect(rowOf(page, fullName(used))).toContainText('Inactivo');
  expect((await single(page, used.id)).isActive).toBe(false);
  await post(page, 'teachers.active', { id: used.id, isActive: true });
});

test('an empty save shows what is missing and sends nothing', async ({
  page,
}) => {
  let sent = 0;
  page.on('request', (request) => create.test(request.url()) && sent++);
  await page.goto('/profesores');
  await page.getByRole('button', { name: 'Agregar profesor' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Guardar profesor' }).click();
  await expect(sheet.getByText('Escribí el apellido.')).toBeVisible();
  await expect(sheet.getByText('Escribí el nombre.')).toBeVisible();
  await expect(sheet.getByRole('textbox', { name: 'Apellido' })).toBeFocused();
  expect(sent).toBe(0);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await page.getByRole('button', { name: 'Agregar profesor' }).click();
  await expect(sheet).toBeVisible();
});

test('a refused save keeps the fields, and the next one works', async ({
  page,
}) => {
  const lastName = `Eta${Math.random().toString(36).slice(2, 8)}`;
  await page.goto('/profesores');
  await page.getByRole('button', { name: 'Agregar profesor' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('textbox', { name: 'Apellido' }).fill(lastName);
  await sheet.getByRole('textbox', { name: 'Nombre' }).fill('Prueba');
  await refuse(page, create, 'El profesor ya existe.');
  isRefusing = true;
  await sheet.getByRole('button', { name: 'Guardar profesor' }).click();
  await expect(sheet.getByRole('alert')).toContainText(
    'El profesor ya existe.',
  );
  await expect(sheet.getByRole('textbox', { name: 'Apellido' })).toHaveValue(
    lastName,
  );
  await expect(sheet.getByRole('textbox', { name: 'Nombre' })).toHaveValue(
    'Prueba',
  );
  await page.unroute(create);
  isRefusing = false;
  await sheet.getByRole('button', { name: 'Guardar profesor' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(`Agregaste a ${lastName} Prueba.`)).toBeVisible();
  const saved = (await list(page)).find(
    (teacher) => teacher.lastName === lastName,
  )!;
  await page.getByRole('link', { name: 'Ver profesor' }).click();
  await expect(page).toHaveURL(`/profesores/${saved.id}`);
});

test('an edit has the values of the teacher and saves the change', async ({
  page,
}) => {
  const teacher = await makeTeacher(page);
  await chooseAction(page, teacher.label, 'Editar');
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('textbox', { name: 'Apellido' })).toHaveValue(
    teacher.lastName,
  );
  await expect(sheet.getByRole('textbox', { name: 'Nombre' })).toHaveValue(
    teacher.name,
  );
  await sheet.getByRole('textbox', { name: 'Nombre' }).fill('Cambio');
  await sheet.getByRole('button', { name: 'Guardar profesor' }).click();
  await expect(sheet).toBeHidden();
  await expect(
    page.getByText(`Guardaste los datos de ${teacher.lastName} Cambio.`),
  ).toBeVisible();
  expect((await single(page, teacher.id)).name).toBe('Cambio');
});

for (const colorScheme of themes)
  test(`the sheet, the menu and the delete dialog pass axe and fit 320 px, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const { label } = await makeTeacher(page);
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 700 });
      await page.goto('/profesores');
      await page.getByRole('button', { name: 'Agregar profesor' }).click();
      const sheet = page.getByRole('dialog');
      await sheet.getByRole('button', { name: 'Guardar profesor' }).click();
      await expect(sheet.getByText('Escribí el apellido.')).toBeVisible();
      await expectAccessible(page, '[role=dialog]');
      await expectNoSidewaysScroll(page);
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();

      await page
        .getByRole('searchbox', { name: 'Buscar profesores' })
        .fill(label);
      await menuOf(page, label).click();
      await expectAccessible(page, '[role=menu]');
      await expectNoSidewaysScroll(page);
      await page.getByRole('menuitem', { name: 'Eliminar' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expectAccessible(page, '[role=alertdialog]');
      await expectNoSidewaysScroll(page);
    }
  });

test('each row equals its row of the API', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/profesores');
  const teachers = await list(page);
  await expect
    .poll(() => idsOf(page))
    .toEqual(teachers.map((teacher) => `/profesores/${teacher.id}`));
  for (const [i, teacher] of teachers.entries()) {
    const row = rowOfId(page, teacher.id);
    const letter = letterOf(teacher.lastName);
    await expect(row.locator('td[aria-hidden]')).toHaveText(
      i > 0 && letter === letterOf(teachers[i - 1]!.lastName) ? '' : letter,
    );
    /** The letter cell is hidden from the tree, so the cells are "Se le debe", "Clases futuras" and the actions. */
    const cells = row.getByRole('cell');
    if (teacher.givenClasses > 0)
      await expect(cells.nth(0)).toHaveAccessibleName(
        classesText(teacher.givenAmount, teacher.givenClasses),
      );
    else await expect(cells.nth(0)).toHaveAccessibleName('Al día');
    if (teacher.comingClasses > 0)
      await expect(cells.nth(1)).toHaveAccessibleName(
        classesText(teacher.comingAmount, teacher.comingClasses),
      );
    else await expect(cells.nth(1)).toHaveText('');
    if (teacher.isActive) await expect(row).not.toContainText('Inactivo');
    else await expect(row).toContainText('Inactivo');
  }
});

test('a teacher with only coming classes and one with one given class show "Pagar"', async ({
  page,
}) => {
  const [base, other] = await list(page);
  const coming = {
    ...base!,
    lastName: 'Alfa',
    name: 'Uno',
    givenAmount: '0.00',
    givenClasses: 0,
    comingAmount: '5000.00',
    comingClasses: 1,
    unpaidSince: null,
  };
  const given = {
    ...other!,
    lastName: 'Beta',
    name: 'Dos',
    givenAmount: '3000.00',
    givenClasses: 1,
    comingAmount: '0.00',
    comingClasses: 0,
    unpaidSince: null,
  };
  await answer(page, 'teachers.list', [coming, given]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/profesores');
  const first = rowOfId(page, coming.id).getByRole('cell');
  await expect(first.nth(0)).toHaveAccessibleName('Al día');
  await expect(first.nth(1)).toHaveAccessibleName(classesText('5000.00', 1));
  await expect(
    page.getByRole('link', { name: 'Pagar a Alfa Uno' }),
  ).toBeVisible();
  const second = rowOfId(page, given.id).getByRole('cell');
  await expect(second.nth(0)).toHaveAccessibleName(classesText('3000.00', 1));
  await expect(second.nth(1)).toHaveText('');
  await expect(
    page.getByRole('link', { name: 'Pagar a Beta Dos' }),
  ).toBeVisible();
});

test('"Pagar" is on the rows with unpaid classes, and it opens the teacher', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/profesores');
  const teachers = await list(page);
  const payable = teachers.filter(hasUnpaid);
  expect(payable.length).toBeGreaterThan(0);
  expect(payable.length).toBeLessThan(teachers.length);
  const links = listOf(page).getByRole('link', { name: /^Pagar a / });
  await expect
    .poll(() =>
      links.evaluateAll((all) => all.map((a) => a.getAttribute('href'))),
    )
    .toEqual(payable.map((teacher) => `/profesores/${teacher.id}`));
  await links.first().click();
  await expect(page).toHaveURL(`/profesores/${payable[0]!.id}`);
});

test('on a phone the payment is in the menu', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/profesores');
  const teachers = await list(page);
  const payer = teachers.find(
    (teacher) =>
      hasUnpaid(teacher) &&
      teachers.filter((other) => fullName(other) === fullName(teacher))
        .length === 1,
  )!;
  await expect(rowOfId(page, payer.id)).toBeVisible();
  await expect(
    listOf(page).getByRole('link', { name: /^Pagar a / }),
  ).toHaveCount(0);
  await expect(
    listOf(page).getByRole('columnheader', { name: 'Clases futuras' }),
  ).toHaveCount(0);
  await expect(rowOfId(page, payer.id).getByRole('cell')).toHaveCount(2);
  await menuOf(page, fullName(payer)).click();
  await page.getByRole('menuitem', { name: 'Registrar pago' }).click();
  await expect(page).toHaveURL(`/profesores/${payer.id}`);

  const { id, label } = await makeTeacher(page);
  await page.goto('/profesores');
  await menuOf(page, label).click();
  const item = page.getByRole('menuitem', { name: /Registrar pago/ });
  await expect(item).toBeDisabled();
  await expect(item).toContainText('No tiene clases sin pagar.');
  await expect(rowOfId(page, id)).toBeVisible();
});

test('the list shows its loading, its error and its empty states', async ({
  page,
}) => {
  const region = listOf(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(listCall, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/profesores');
  await expect(region.getByText('Cargando')).toHaveCount(1);
  release();
  await expect(rowsOf(page).first()).toBeVisible();
  await page.unroute(listCall);

  await page.route(listCall, (route) => route.abort());
  await page.goto('/profesores');
  await expect(region.getByRole('alert')).toHaveText(
    'Algo salió mal. Probá de nuevo.',
  );
  await page.unroute(listCall);
  await region.getByRole('button', { name: 'Reintentar' }).click();
  await expect(rowsOf(page).first()).toBeVisible();
  await expect(region.getByRole('alert')).toHaveCount(0);
  await expect(region).toBeFocused();

  const teachers = await list(page);
  const one = teachers.find(
    (teacher) =>
      teachers.filter((other) => fullName(other) === fullName(teacher))
        .length === 1,
  )!;
  const search = page.getByRole('searchbox', { name: 'Buscar profesores' });
  await search.fill(fullName(one));
  await expect(rowsOf(page)).toHaveCount(1);
  await expect(rowOf(page, fullName(one))).toBeVisible();
  await search.fill('qqqqqq');
  await expect(
    region.getByText('No hay profesores con “qqqqqq”.'),
  ).toBeVisible();

  await search.fill('');
  await expect(rowsOf(page).first()).toBeVisible();
  const shown = await rowsOf(page).count();
  await page.route(listCall, (route) => route.abort());
  await page.evaluate(() =>
    window.dispatchEvent(new Event('visibilitychange')),
  );
  await expect(region.getByRole('alert')).toHaveText(
    'Algo salió mal. Probá de nuevo.',
  );
  await expect(rowsOf(page)).toHaveCount(shown);
  await page.unroute(listCall);
  await region.getByRole('button', { name: 'Reintentar' }).click();
  await expect(region.getByRole('alert')).toHaveCount(0);

  await answer(page, 'teachers.list', []);
  await page.goto('/profesores');
  await expect(region.getByText('Todavía no hay profesores.')).toBeVisible();
  await expect(
    region.getByRole('button', { name: 'Agregar profesor' }),
  ).toBeVisible();
});

for (const colorScheme of themes)
  test(`the list passes axe and fits 320 px with a long name, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await post(page, 'teachers.create', {
      name: 'Prueba',
      lastName: `Larga${'x'.repeat(50)}`,
    });
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 700 });
      await page.goto('/profesores');
      await expect(rowsOf(page).first()).toBeVisible();
      await expectAccessible(page, '[aria-label="Lista de profesores"]');
      await expectNoSidewaysScroll(page);
    }
  });
