import { expect, test, type Page } from '@playwright/test';
import type { Student } from '../../src/components/student-actions.tsx';
import { fullName, hours, money, moneyText } from '../../src/format.ts';
import { post, read, refuse } from './api.ts';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  failOnPageFailures,
  themes,
} from './checks.ts';

const active = /students\.active/;
const create = /students\.create/;

let isRefusing = false;
test.beforeEach(() => {
  isRefusing = false;
});
failOnPageFailures(
  (response) =>
    isRefusing &&
    [active, create].some((procedure) => procedure.test(response.url())),
);

const list = (page: Page): Promise<Student[]> => read(page, 'students.list');
const single = (page: Page, id: string): Promise<Student> =>
  read(page, 'students.single', { id });

/** A student with no payment and no class, with a name that no other has. */
async function makeStudent(page: Page) {
  const suffix = Math.random().toString(36).slice(2, 8);
  const student = { name: 'Prueba', lastName: `Zeta${suffix}` };
  const response = await post(page, 'students.create', student);
  const { id } = (await response.json()).result.data.json;
  return { id: id as string, ...student, label: fullName(student) };
}

const rowOf = (page: Page, label: string) =>
  page.getByRole('row').filter({
    has: page.getByRole('link', { name: label, exact: true }),
  });
const listOf = (page: Page) =>
  page.getByRole('region', { name: 'Lista de alumnos' });
const menuOf = (page: Page, label: string) =>
  page.getByRole('button', { name: `Acciones de ${label}` });

async function chooseAction(page: Page, label: string, action: string) {
  await page.goto('/alumnos');
  await menuOf(page, label).click();
  await page.getByRole('menuitem', { name: action }).click();
}

test('a deactivated student comes back with "Deshacer"', async ({ page }) => {
  const { id, label } = await makeStudent(page);
  await chooseAction(page, label, 'Desactivar');
  await expect(page.getByText(`Desactivaste a ${label}.`)).toBeVisible();
  await expect(rowOf(page, label)).toContainText('Inactivo');
  expect((await single(page, id)).isActive).toBe(false);
  await page.getByRole('button', { name: 'Deshacer', exact: true }).click();
  await expect(rowOf(page, label)).not.toContainText('Inactivo');
  expect((await single(page, id)).isActive).toBe(true);
});

test('the toast of a deactivation outlives its row', async ({ page }) => {
  const { id, label } = await makeStudent(page);
  await chooseAction(page, label, 'Desactivar');
  await expect(page.getByText(`Desactivaste a ${label}.`)).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Buscar alumnos' });
  await search.fill('Nadie con este nombre');
  await expect(rowOf(page, label)).toHaveCount(0);
  await page.getByRole('button', { name: 'Deshacer', exact: true }).click();
  await expect(
    page.getByText(`Activaste a ${label}.`, { exact: true }).first(),
  ).toBeVisible();
  expect((await single(page, id)).isActive).toBe(true);
  await search.fill('');
  await expect(rowOf(page, label)).not.toContainText('Inactivo');
});

test('a dialog opened during the fade of another one stays open', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const { label } = await makeStudent(page);
  await chooseAction(page, label, 'Eliminar');
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('button', { name: 'Agregar alumno' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(500);
  await expect(sheet).toBeVisible();
});

test('a refused toggle shows its reason and keeps the row', async ({
  page,
}) => {
  const { id, label } = await makeStudent(page);
  await page.goto('/alumnos');
  await refuse(page, active, 'El alumno no existe.');
  isRefusing = true;
  await menuOf(page, label).click();
  await page.getByRole('menuitem', { name: 'Desactivar' }).click();
  await expect(page.getByText('El alumno no existe.')).toBeVisible();
  await expect(rowOf(page, label)).not.toContainText('Inactivo');
  expect((await single(page, id)).isActive).toBe(true);
});

test('the delete dialog names the student, and a used student stays inactive', async ({
  page,
}) => {
  const { id, label } = await makeStudent(page);
  await chooseAction(page, label, 'Eliminar');
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText(`¿Eliminar a ${label}?`);
  await expect(dialog).toContainText(
    'Si tiene pagos o clases, no se borra: queda inactivo.',
  );
  await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toBeHidden();
  await expect(menuOf(page, label)).toBeFocused();
  await menuOf(page, label).click();
  await page.getByRole('menuitem', { name: 'Eliminar' }).click();
  await dialog.getByRole('button', { name: 'Eliminar alumno' }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByText(`${label} ya no está entre los alumnos activos.`),
  ).toBeVisible();
  await expect(rowOf(page, label)).toHaveCount(0);
  await expect(listOf(page)).toBeFocused();
  expect((await list(page)).some((student) => student.id === id)).toBe(false);

  const students = await list(page);
  const debtor = students.find(
    (student) =>
      student.isActive &&
      Number(student.debtHours) > 0 &&
      students.filter((other) => fullName(other) === fullName(student))
        .length === 1,
  )!;
  const debtorLabel = fullName(debtor);
  await chooseAction(page, debtorLabel, 'Eliminar');
  await dialog.getByRole('button', { name: 'Eliminar alumno' }).click();
  await expect(dialog).toBeHidden();
  await expect(rowOf(page, debtorLabel)).toContainText('Inactivo');
  expect((await single(page, debtor.id)).isActive).toBe(false);
  await post(page, 'students.active', { id: debtor.id, isActive: true });
});

test('a refused save keeps the fields, and the next one works', async ({
  page,
}) => {
  const suffix = Math.random().toString(36).slice(2, 8);
  const lastName = `Eta${suffix}`;
  await page.goto('/alumnos');
  await page.getByRole('button', { name: 'Agregar alumno' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('textbox', { name: 'Apellido' }).fill(lastName);
  await sheet.getByRole('textbox', { name: 'Nombre' }).fill('Prueba');
  await sheet.getByRole('textbox', { name: 'Carrera (opcional)' }).fill('Arte');
  await refuse(page, create, 'El alumno ya existe.');
  isRefusing = true;
  await sheet.getByRole('button', { name: 'Guardar alumno' }).click();
  await expect(sheet.getByRole('alert')).toContainText('El alumno ya existe.');
  await expect(sheet.getByRole('textbox', { name: 'Apellido' })).toHaveValue(
    lastName,
  );
  await expect(
    sheet.getByRole('textbox', { name: 'Carrera (opcional)' }),
  ).toHaveValue('Arte');
  await page.unroute(create);
  isRefusing = false;
  await sheet.getByRole('button', { name: 'Guardar alumno' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(`Agregaste a ${lastName} Prueba.`)).toBeVisible();
  const saved = (await list(page)).find(
    (student) => student.lastName === lastName,
  )!;
  expect(saved.university).toBeNull();
  expect(saved.faculty).toBeNull();
  expect(saved.course).toBe('Arte');
  await page.getByRole('link', { name: 'Ver alumno' }).click();
  await expect(page).toHaveURL(`/alumnos/${saved.id}`);
});

test('a first save shows what is missing and focuses the first', async ({
  page,
}) => {
  let sent = 0;
  page.on('request', (request) => create.test(request.url()) && sent++);
  await page.goto('/alumnos');
  await page.getByRole('button', { name: 'Agregar alumno' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Guardar alumno' }).click();
  await expect(sheet.getByText('Escribí el apellido.')).toBeVisible();
  await expect(sheet.getByText('Escribí el nombre.')).toBeVisible();
  await expect(sheet.getByRole('textbox', { name: 'Apellido' })).toBeFocused();
  expect(sent).toBe(0);
});

test('an edit has the values of the student and asks before it drops a change', async ({
  page,
}) => {
  const student = await makeStudent(page);
  await post(page, 'students.edit', {
    id: student.id,
    name: student.name,
    lastName: student.lastName,
    university: 'Uni',
    faculty: 'Fac',
    course: 'Cur',
  });
  await chooseAction(page, student.label, 'Editar');
  const sheet = page.getByRole('dialog');
  const field = (name: string) => sheet.getByRole('textbox', { name });
  await expect(field('Apellido')).toHaveValue(student.lastName);
  await expect(field('Nombre')).toHaveValue(student.name);
  await expect(field('Universidad (opcional)')).toHaveValue('Uni');
  await expect(field('Facultad (opcional)')).toHaveValue('Fac');
  await expect(field('Carrera (opcional)')).toHaveValue('Cur');
  await field('Nombre').fill('Cambio');
  await page.keyboard.press('Escape');
  await expect(page.getByText('¿Descartar los cambios?')).toBeVisible();
  await page.getByRole('button', { name: 'Seguir editando' }).click();
  await expect(field('Nombre')).toHaveValue('Cambio');
  await sheet.getByRole('button', { name: 'Guardar alumno' }).click();
  await expect(sheet).toBeHidden();
  await expect(
    page.getByText(`Guardaste los datos de ${student.lastName} Cambio.`),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver alumno' })).toHaveAttribute(
    'href',
    `/alumnos/${student.id}`,
  );
  expect((await single(page, student.id)).name).toBe('Cambio');
});

const rowOfId = (page: Page, id: string) =>
  page
    .getByRole('row')
    .filter({ has: page.locator(`a[href="/alumnos/${id}"]`) });

test('the bars of both sides share one scale and hide below 1280 px', async ({
  page,
}) => {
  const students = await list(page);
  const byDebt = [...students].sort((a, b) => +b.debtHours - +a.debtHours)[0]!;
  const byFavor = [...students].sort((a, b) => +b.balance - +a.balance)[0]!;
  const max = Math.max(+byDebt.debtHours, +byFavor.balance);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/alumnos');
  for (const [student, own] of [
    [byDebt, +byDebt.debtHours],
    [byFavor, +byFavor.balance],
  ] as const) {
    const bar = rowOfId(page, student.id).locator('[data-slot=hour-bar]');
    const box = (await bar.boundingBox())!;
    expect(Math.abs(box.width - (own / max) * 88)).toBeLessThan(1);
  }
  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(page.locator('[data-slot=hour-bar]').first()).toBeHidden();
});

test('a row shows what the student owes or has', async ({ page }) => {
  const students = await list(page);
  const debtor = students.find(
    (s) => Number(s.debtHours) > 0 && Number(s.comingDebtAmount) > 0,
  )!;
  const saved = students.find(
    (s) => Number(s.debtHours) === 0 && Number(s.balance) > 0,
  )!;
  const { label } = await makeStudent(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/alumnos');
  const debtRow = rowOfId(page, debtor.id);
  await expect(debtRow).toContainText(money(debtor.debtAmount));
  await expect(
    debtRow.getByRole('cell', { name: hours(debtor.debtHours), exact: true }),
  ).toBeVisible();
  await expect(debtRow).toContainText(
    Number(debtor.comingDebtAmount) === Number(debtor.debtAmount)
      ? 'todo de clases futuras'
      : `${moneyText(debtor.comingDebtAmount)} de futuras`,
  );
  await expect(
    rowOfId(page, saved.id).getByRole('cell', {
      name: hours(saved.balance),
      exact: true,
    }),
  ).toBeVisible();
  await expect(rowOf(page, label)).toContainText('Sin horas');
});

test('the list shows its error, its empty state and its rows', async ({
  page,
}) => {
  const students = /students\.list/;
  const region = listOf(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(students, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/alumnos');
  await expect(region.getByText('Cargando')).toHaveCount(1);
  release();
  await expect(region.getByRole('row').nth(1)).toBeVisible();
  await page.unroute(students);

  await page.route(students, (route) => route.abort());
  await page.goto('/alumnos');
  await expect(region.getByRole('alert')).toHaveText(
    'Algo salió mal. Probá de nuevo.',
  );
  await page.unroute(students);
  await region.getByRole('button', { name: 'Reintentar' }).click();
  await expect(region.getByRole('row').nth(1)).toBeVisible();
  await expect(region.getByRole('alert')).toHaveCount(0);
  await expect(region).toBeFocused();

  /** The call can travel in a batch, so only its own answer is empty. */
  await page.route(students, async (route) => {
    const response = await route.fetch();
    const names = decodeURIComponent(
      new URL(route.request().url()).pathname.split('/api/trpc/')[1]!,
    ).split(',');
    const body = await response.json();
    body[names.indexOf('students.list')] = {
      result: { data: { json: [] } },
    };
    await route.fulfill({ response, json: body });
  });
  await page.goto('/alumnos');
  await expect(region.getByText('Todavía no hay alumnos.')).toBeVisible();
  await expect(
    region.getByRole('button', { name: 'Agregar alumno' }),
  ).toBeVisible();
});

for (const colorScheme of themes)
  test(`the list passes axe and fits 320 px with debtors and a long name, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const debtor = (await list(page)).find((s) => Number(s.debtHours) > 0)!;
    const lastName = `Larga${'x'.repeat(50)}`;
    await post(page, 'students.create', {
      name: 'Prueba',
      lastName,
      course: `Carrera${'y'.repeat(50)}`,
    });
    for (const width of [1440, 320])
      for (const search of [debtor.lastName, lastName]) {
        await page.setViewportSize({ width, height: 700 });
        await page.goto('/alumnos');
        await page
          .getByRole('searchbox', { name: 'Buscar alumnos' })
          .fill(search);
        /** Rows exist, and the search already took the rest away. */
        await expect
          .poll(async () => {
            const rows = await listOf(page).getByRole('row').count();
            return rows > 0 && rows < 12;
          })
          .toBe(true);
        await expectAccessible(page, '[aria-label="Lista de alumnos"]');
        await expectNoSidewaysScroll(page);
      }
  });

for (const colorScheme of themes)
  test(`the sheet, the menu and the dialog pass axe and fit 320 px, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const { label } = await makeStudent(page);
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 700 });
      await page.goto('/alumnos');
      await page.getByRole('button', { name: 'Agregar alumno' }).click();
      const sheet = page.getByRole('dialog');
      await sheet.getByRole('button', { name: 'Guardar alumno' }).click();
      await expect(sheet.getByText('Escribí el apellido.')).toBeVisible();
      await expectAccessible(page, '[role=dialog]');
      await expectNoSidewaysScroll(page);
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();

      await menuOf(page, label).click();
      await expect(page.getByRole('menu')).toBeVisible();
      await expectAccessible(page, '[role=menu]');
      await expectNoSidewaysScroll(page);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toBeHidden();
      await menuOf(page, label).click();
      await page.getByRole('menuitem', { name: 'Eliminar' }).click();
      const dialog = page.getByRole('alertdialog');
      await expect(dialog).toBeVisible();
      await expectAccessible(page, '[role=alertdialog]');
      await expectNoSidewaysScroll(page);
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      await expect(dialog).toBeHidden();
    }
  });
