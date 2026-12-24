import { expect, test, type Page } from '@playwright/test';
import type { Student } from '../../src/components/student-actions.tsx';
import {
  fullName,
  hours,
  matches,
  money,
  moneyText,
  thisMonth,
} from '../../src/format.ts';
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
/** The value of one total of the strip. */
const factOf = (page: Page, label: string) =>
  listOf(page)
    .locator('dl > div')
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator('dd');
const rowsOf = (page: Page) => listOf(page).locator('tbody').getByRole('row');
const filtersOf = (page: Page) =>
  page.getByRole('radiogroup', { name: 'Filtrar alumnos' });
const filterOf = (page: Page, name: string) =>
  filtersOf(page).getByRole('radio', { name });
const headOf = (page: Page, name: string) =>
  listOf(page).getByRole('columnheader', { name, exact: true });
const orderOf = (page: Page) =>
  page.getByRole('button', { name: 'Mayor deuda primero' });
const bandOf = (page: Page) => orderOf(page).locator('..');
/** The address of the first link of each row. */
const idsOf = (page: Page) =>
  rowsOf(page).evaluateAll((rows) =>
    rows.map((row) => row.querySelector('a')!.getAttribute('href')),
  );
/** The rows of the API, the larger debt first and then the more hours. */
const byDebt = (students: Student[]) =>
  students
    .toSorted(
      (a, b) =>
        Number(b.debtAmount) - Number(a.debtAmount) ||
        Number(b.debtHours) - Number(a.debtHours),
    )
    .map((s) => `/alumnos/${s.id}`);
const searchOf = (page: Page) =>
  page.getByRole('searchbox', { name: 'Buscar alumnos' });
const listCall = /students\.list/;

/** The call can travel in a batch, so only its own answer changes. */
const answerWith = (page: Page, answer: Student[]) =>
  page.route(listCall, async (route) => {
    const response = await route.fetch();
    const names = decodeURIComponent(
      new URL(route.request().url()).pathname.split('/api/trpc/')[1]!,
    ).split(',');
    const body = await response.json();
    body[names.indexOf('students.list')] = {
      result: { data: { json: answer } },
    };
    await route.fulfill({ response, json: body });
  });
const menuOf = (page: Page, label: string) =>
  page.getByRole('button', { name: `Acciones de ${label}` });

/** An active student with debt and a name that no other has. */
const debtorOf = (students: Student[]) =>
  students.find(
    (student) =>
      student.isActive &&
      Number(student.debtHours) > 0 &&
      students.filter((other) => fullName(other) === fullName(student))
        .length === 1,
  )!;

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
  const debtor = debtorOf(students);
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

test('the strip shows the whole academy, whatever the search', async ({
  page,
}) => {
  const students = await list(page);
  const sum = (
    key: 'debtAmount' | 'debtHours' | 'balance' | 'comingDebtAmount',
  ) => students.reduce((total, student) => total + Number(student[key]), 0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/alumnos');
  const expectStrip = async () => {
    await expect(factOf(page, 'Activos')).toHaveText(
      String(students.filter((s) => s.isActive).length),
    );
    await expect(factOf(page, 'Con deuda')).toHaveText(
      String(students.filter((s) => Number(s.debtHours) > 0).length),
    );
    await expect(factOf(page, 'Total por cobrar')).toContainText(
      `Debe ${money(sum('debtAmount'))}`,
    );
    await expect(factOf(page, 'Total por cobrar')).toContainText(
      `incluye ${moneyText(sum('comingDebtAmount'))} de clases futuras`,
    );
    await expect(factOf(page, 'Horas que deben')).toHaveText(
      hours(sum('debtHours')),
    );
    await expect(factOf(page, 'Horas a favor')).toHaveText(
      hours(sum('balance')),
    );
  };
  await expectStrip();
  await page
    .getByRole('searchbox', { name: 'Buscar alumnos' })
    .fill('Nadie con este nombre');
  await expect(listOf(page).getByRole('row')).toHaveCount(0);
  await expectStrip();
});

test('"Cobrar" is only on the rows with debt', async ({ page }) => {
  const debtors = (await list(page)).filter((s) => Number(s.debtHours) > 0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/alumnos');
  await expect(
    listOf(page).getByRole('button', { name: /^Cobrar a / }),
  ).toHaveCount(debtors.length);
});

test('a student is charged from the list, and the focus stays in it', async ({
  page,
}) => {
  const debtor = debtorOf(await list(page));
  const label = fullName(debtor);
  const payments = async () =>
    (
      await read(page, 'students.history', {
        studentId: debtor.id,
        month: thisMonth(),
      })
    ).filter((entry: { type: string }) => entry.type === 'payment');
  const before = new Set((await payments()).map((p: { id: string }) => p.id));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/alumnos');
  await page.getByRole('button', { name: `Cobrar a ${label}` }).click();
  const sheet = page.getByRole('dialog', { name: 'Cobrar deuda' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Registrar cobro' }).click();
  await expect(sheet).toBeHidden();
  await expect(
    page.getByRole('button', { name: `Cobrar a ${label}` }),
  ).toHaveCount(0);
  expect(Number((await single(page, debtor.id)).debtHours)).toBe(0);
  /** The button is gone, so the focus is in the list: on the section or on the menu of the row. */
  await expect(listOf(page).locator(':focus, :scope:focus')).toHaveCount(1);
  await menuOf(page, label).click();
  await page.getByRole('menuitem', { name: 'Registrar cobro' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Registrar cobro' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  const added = (await payments()).filter(
    (p: { id: string }) => !before.has(p.id),
  );
  expect(added).toHaveLength(1);
  await post(page, 'payments.undo', { id: added[0].id });
});

test('the menu has the cobro for a student with no debt, and for a debtor on a phone', async ({
  page,
}) => {
  const { label } = await makeStudent(page);
  await chooseAction(page, label, 'Registrar cobro');
  await expect(
    page.getByRole('dialog', { name: 'Registrar cobro' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  const debtor = debtorOf(await list(page));
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/alumnos');
  await expect(rowOf(page, fullName(debtor))).toBeVisible();
  await expect(
    listOf(page).getByRole('button', { name: /^Cobrar a / }),
  ).toHaveCount(0);
  await menuOf(page, fullName(debtor)).click();
  await page.getByRole('menuitem', { name: 'Cobrar deuda' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Cobrar deuda' }),
  ).toBeVisible();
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
  const region = listOf(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(listCall, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/alumnos');
  await expect(region.getByText('Cargando')).toHaveCount(1);
  await expect(factOf(page, 'Activos')).toHaveText('—');
  await expect(filtersOf(page).getByRole('radio')).toHaveText([
    /—/,
    /—/,
    /—/,
    /—/,
  ]);
  for (const label of [
    'Con deuda',
    'Total por cobrar',
    'Horas que deben',
    'Horas a favor',
  ])
    await expect(factOf(page, label)).toHaveText('—');
  release();
  await expect(region.getByRole('row').nth(1)).toBeVisible();
  await page.unroute(listCall);

  await page.route(listCall, (route) => route.abort());
  await page.goto('/alumnos');
  await expect(region.getByRole('alert')).toHaveText(
    'Algo salió mal. Probá de nuevo.',
  );
  await page.unroute(listCall);
  await region.getByRole('button', { name: 'Reintentar' }).click();
  await expect(region.getByRole('row').nth(1)).toBeVisible();
  await expect(region.getByRole('alert')).toHaveCount(0);
  await expect(region).toBeFocused();

  await answerWith(page, []);
  await page.goto('/alumnos');
  await expect(region.getByText('Todavía no hay alumnos.')).toBeVisible();
  await expect(factOf(page, 'Total por cobrar')).toHaveText(money(0));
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

test('each filter counts the rows that it shows', async ({ page }) => {
  const all = await list(page);
  const conditions: [string, (s: Student) => boolean][] = [
    ['Todos', () => true],
    ['Con deuda', (s) => Number(s.debtHours) > 0],
    [
      'Sin horas',
      (s) => s.isActive && Number(s.debtHours) <= 0 && Number(s.balance) === 0,
    ],
    ['Inactivos', (s) => !s.isActive],
  ];
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const search of ['', debtorOf(all).lastName]) {
    await page.goto('/alumnos');
    await searchOf(page).fill(search);
    const found = all.filter((s) => matches(fullName(s), search));
    for (const [name, is] of conditions) {
      const count = found.filter(is).length;
      await expect(filterOf(page, name)).toHaveText(
        new RegExp(`^${name} ${count}$`),
      );
      await filterOf(page, name).click();
      await expect(rowsOf(page)).toHaveCount(count);
    }
  }
});

test('"Back" from a student keeps the search and the filter', async ({
  page,
}) => {
  const debtor = debtorOf(await list(page));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/alumnos');
  await searchOf(page).fill(debtor.lastName);
  await filterOf(page, 'Con deuda').click();
  await expect(page).toHaveURL(/filtro=deuda/);
  await headOf(page, 'Debe').getByRole('button').click();
  await expect(headOf(page, 'Debe')).toHaveAttribute('aria-sort', 'descending');
  const count = (await list(page)).filter(
    (s) => Number(s.debtHours) > 0 && matches(fullName(s), debtor.lastName),
  ).length;
  await expect(rowsOf(page)).toHaveCount(count);
  const names = await rowsOf(page).allTextContents();
  await page.getByRole('link', { name: fullName(debtor), exact: true }).click();
  await expect(page).toHaveURL(`/alumnos/${debtor.id}`);
  await page.goBack();
  await expect(searchOf(page)).toHaveValue(debtor.lastName);
  await expect(filterOf(page, 'Con deuda')).toBeChecked();
  await expect(headOf(page, 'Debe')).toHaveAttribute('aria-sort', 'descending');
  await expect(rowsOf(page)).toHaveText(names);
});

test('a typed search replaces its entry and a filter adds one', async ({
  page,
}) => {
  const surname = debtorOf(await list(page)).lastName.slice(0, 3);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/clases');
  await page.getByRole('link', { name: 'Alumnos', exact: true }).click();
  const searchOfUrl = () => new URL(page.url()).searchParams.get('buscar');
  await searchOf(page).pressSequentially(surname);
  await expect.poll(searchOfUrl).toBe(surname);
  await page.goBack();
  await expect(page).toHaveURL(/\/clases$/);
  await page.goForward();
  await searchOf(page).fill(surname);
  await filterOf(page, 'Con deuda').click();
  await expect(page).toHaveURL(/filtro=deuda/);
  await page.goBack();
  await expect(searchOf(page)).toHaveValue(surname);
  await expect
    .poll(() => new URL(page.url()).search)
    .toBe(`?buscar=${surname}`);
});

test('typing in the middle of a word keeps the caret', async ({ page }) => {
  await page.goto('/alumnos');
  const search = searchOf(page);
  await search.pressSequentially('acua');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('ñ');
  await expect(search).toHaveValue('acuña');
  expect(await search.evaluate((e: HTMLInputElement) => e.selectionStart)).toBe(
    4,
  );
});

test('a bad address shows every student', async ({ page }) => {
  const all = await list(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/alumnos?filtro=zzz&orden=1');
  await expect(filterOf(page, 'Todos')).toBeChecked();
  await expect(headOf(page, 'Alumno')).toHaveAttribute(
    'aria-sort',
    'ascending',
  );
  await expect(rowsOf(page)).toHaveCount(all.length);
});

test('"Limpiar filtros" brings every row back and keeps the order', async ({
  page,
}) => {
  const all = await list(page);
  const search = 'x'.repeat(60);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/alumnos?filtro=inactivos&orden=deuda');
  await searchOf(page).fill(search);
  await expect(page.getByText(`No hay alumnos con “${search}”.`)).toBeVisible();
  await expectNoSidewaysScroll(page);
  expect(
    (await page.getByRole('heading', { name: 'Alumnos' }).boundingBox())!
      .height,
  ).toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(rowsOf(page)).toHaveCount(all.length);
  await expect(searchOf(page)).toHaveValue('');
  await expect(listOf(page)).toBeFocused();
  expect(new URL(page.url()).search).toBe('?orden=deuda');

  await answerWith(page, [all.find((s) => s.isActive)!]);
  await page.goto('/alumnos?filtro=inactivos');
  await expect(page.getByText('No hay alumnos en este filtro.')).toBeVisible();
});

for (const colorScheme of themes)
  test(`the filtered list passes axe and fits 320 px, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const { lastName } = debtorOf(await list(page));
    for (const width of [1440, 320])
      for (const query of [
        'filtro=deuda',
        'filtro=deuda&orden=deuda',
        `buscar=${lastName}`,
        'buscar=zzzz',
      ]) {
        await page.setViewportSize({ width, height: 700 });
        await page.goto(`/alumnos?${query}`);
        await expect(
          query === 'buscar=zzzz'
            ? page.getByText('No hay alumnos con “zzzz”.')
            : rowsOf(page).first(),
        ).toBeVisible();
        await expectAccessible(page, 'main');
        await expectNoSidewaysScroll(page);
      }
  });

test('the order by debt, in the head and in the band', async ({ page }) => {
  const all = await list(page);
  const surname = all.map((s) => `/alumnos/${s.id}`);
  const ordered = byDebt(all);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/alumnos');
  await expect(rowsOf(page)).toHaveCount(all.length);
  await expect(rowsOf(page).first().locator('td[aria-hidden]')).not.toBeEmpty();
  await expect(headOf(page, 'Alumno')).toHaveAttribute(
    'aria-sort',
    'ascending',
  );
  await headOf(page, 'Debe').getByRole('button').click();
  await expect.poll(() => idsOf(page)).toEqual(ordered);
  await expect(headOf(page, 'Debe')).toHaveAttribute('aria-sort', 'descending');
  await expect(headOf(page, 'Alumno')).not.toHaveAttribute('aria-sort');
  await expect(rowsOf(page).locator('td[aria-hidden]:not(:empty)')).toHaveCount(
    0,
  );
  await page.goBack();
  await expect(headOf(page, 'Alumno')).toHaveAttribute(
    'aria-sort',
    'ascending',
  );
  await expect.poll(() => idsOf(page)).toEqual(surname);

  await headOf(page, 'Debe').getByRole('button').click();
  await expect.poll(() => idsOf(page)).toEqual(ordered);
  await headOf(page, 'Alumno').getByRole('button').click();
  await expect.poll(() => idsOf(page)).toEqual(surname);

  await page.setViewportSize({ width: 375, height: 700 });
  await orderOf(page).click();
  await expect(orderOf(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => idsOf(page)).toEqual(ordered);
  await orderOf(page).click();
  await expect(orderOf(page)).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => idsOf(page)).toEqual(surname);

  /** The same amount and other hours: the hours decide. */
  const [first, second] = all.filter((s) => s.isActive);
  await answerWith(page, [
    { ...first!, debtAmount: '1000', debtHours: '1' },
    { ...second!, debtAmount: '1000', debtHours: '2' },
  ]);
  await page.goto('/alumnos?orden=deuda');
  await expect
    .poll(() => idsOf(page))
    .toEqual([`/alumnos/${second!.id}`, `/alumnos/${first!.id}`]);
});

test('the band counts the whole academy', async ({ page }) => {
  const all = await list(page);
  const debtors = all.filter((s) => Number(s.debtHours) > 0);
  const total = debtors.reduce((sum, s) => sum + Number(s.debtAmount), 0);
  await page.setViewportSize({ width: 320, height: 700 });
  for (const query of ['', '?filtro=inactivos']) {
    await page.goto(`/alumnos${query}`);
    await expect(rowsOf(page).first()).toBeVisible();
    const band = bandOf(page);
    await expect(band).toContainText(
      debtors.length === 1 ? 'Debe 1' : `Deben ${debtors.length}`,
    );
    await expect(band).toContainText(money(total));
  }

  await answerWith(page, [
    { ...all.find((s) => s.isActive)!, debtAmount: '0', debtHours: '0' },
  ]);
  await page.goto('/alumnos');
  await expect(bandOf(page)).toContainText('Nadie debe');
  await expect(bandOf(page)).toContainText(money(0));

  const debtor = debtors[0]!;
  await answerWith(page, [debtor]);
  await page.goto('/alumnos');
  await expect(bandOf(page)).toContainText('Debe 1');
  await expect(bandOf(page)).toContainText(money(debtor.debtAmount));
});
