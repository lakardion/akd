import { expect, test, type Page } from '@playwright/test';
import type { Teacher } from '../../src/components/teacher-actions.tsx';
import { fullName } from '../../src/format.ts';
import { makeTeacher, post, read, refuse } from './api.ts';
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
  page.getByRole('listitem').filter({
    has: page.getByRole('link', { name: label, exact: true }),
  });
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
