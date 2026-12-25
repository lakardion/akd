import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  day,
  fullName,
  hoursText,
  instant,
  isoDay,
  money,
  times,
} from '../../src/format.ts';
import { makeStudent, makeTeacher, post, read } from './api.ts';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  failOnPageFailures,
  themes,
} from './checks.ts';

/** A computer outside Argentina must still see and save the hour of Argentina. */
test.use({ timezoneId: 'Asia/Tokyo' });
failOnPageFailures();

const classesOf = async (page: Page, teacherId: string) =>
  (await read(page, 'classSessions.list', { teacherId })).classSessions;

/** The student has 1 h, so a class of 2 h leaves a debt of 1 h. */
const buyOneHour = async (page: Page, studentId: string) => {
  const [studentRate] = (
    await read(page, 'rates.hourRates', {
      type: 'STUDENT',
    })
  ).filter((row: { rate: string }) => Number(row.rate) > 0);
  await post(
    page,
    'payments.create',
    {
      studentId: studentId,
      date: new Date().toISOString(),
      paymentMethod: 'CASH',
      purchase: { hourRateId: studentRate.id, hours: '1' },
    },
    ['date'],
  );
};

type Person = Awaited<ReturnType<typeof makeTeacher>>;

const openSheet = async (page: Page) => {
  await page.goto('/clases');
  await page.getByRole('button', { name: 'Agregar clase' }).click();
  return page.getByRole('dialog');
};
const saveButton = (sheet: Locator) =>
  sheet.getByRole('button', { name: 'Guardar clase' });
const hoursBox = (sheet: Locator) =>
  sheet.getByRole('textbox', { name: 'Duración (h)' });
const checking = (sheet: Locator) => sheet.getByText('Revisando las horas…');

/** Picks the teacher, the first price, the hours and the students. */
async function fill(
  sheet: Locator,
  {
    teacher,
    hours,
    students = [],
  }: { teacher: Person; hours: string; students?: Person[] },
) {
  await sheet
    .getByRole('combobox', { name: 'Profesor', exact: true })
    .fill(teacher.lastName);
  await sheet.getByRole('option', { name: teacher.label }).click();
  await sheet
    .getByRole('combobox', { name: 'Precio del profesor por hora' })
    .selectOption({ index: 1 });
  await hoursBox(sheet).fill(hours);
  for (const student of students) {
    await sheet
      .getByRole('combobox', { name: 'Alumnos (opcional)' })
      .fill(student.lastName);
    await sheet.getByRole('option', { name: student.label }).click();
  }
}

test('a new class with a debt is saved on the Argentine hour', async ({
  page,
}) => {
  const events: string[] = [];
  page.on('request', (request) => {
    const [name] = /classSessions\.(create|preview)/.exec(request.url()) ?? [];
    if (name) events.push(name);
  });
  await page.setViewportSize({ width: 375, height: 812 });
  const student = await makeStudent(page);
  const teacher = await makeTeacher(page);
  const sheet = await openSheet(page);
  await fill(sheet, { teacher, hours: '1,5', students: [student] });

  const debts = sheet.getByRole('region', { name: 'Horas que faltan' });
  await expect(debts).toContainText(student.label);
  await expect(debts).toContainText(`Le faltan ${hoursText('1.5')}`);
  const rate = debts.getByRole('textbox', {
    name: `Precio por hora de ${student.label}`,
  });
  await expect(debts).toBeInViewport({ ratio: 0.9 });
  await expect(saveButton(sheet)).toBeEnabled();
  await saveButton(sheet).click();
  await expect(debts.getByText('Escribí el precio por hora.')).toBeVisible();
  await expect(rate).toBeFocused();
  expect(events).not.toContain('classSessions.create');

  await rate.fill('1000');
  await saveButton(sheet).click();
  await expect(sheet).toBeHidden();
  const date = instant(isoDay(), '08:00');
  await expect(
    page.getByText(
      `Agregaste la clase de ${teacher.label}, ${day(date)}, ${times(date, '1.5')}.`,
    ),
  ).toBeVisible();
  expect(events.slice(events.indexOf('classSessions.create'))).toEqual([
    'classSessions.create',
  ]);

  const [row, ...others] = await classesOf(page, teacher.id);
  expect(others).toEqual([]);
  expect(row.date).toBe(date.toISOString());
  expect(row.students).toMatchObject([
    { id: student.id, debtHours: '1.50', debtAmount: '1500.00' },
  ]);
  await page.goto(`/alumnos/${student.id}`);
  await expect(
    page
      .getByText(`Debe ${money('1500.00')}`)
      .locator('visible=true')
      .first(),
  ).toBeVisible();
});

test('a save with missing fields shows each one and focuses the first', async ({
  page,
}) => {
  const sheet = await openSheet(page);
  await saveButton(sheet).click();
  for (const text of [
    'Escribí la duración.',
    'Elegí un profesor.',
    'Elegí un precio.',
  ])
    await expect(
      sheet.getByRole('alert').filter({ hasText: text }),
    ).toBeVisible();
  await expect(sheet.getByText('Requerido')).toHaveCount(0);
  await expect(hoursBox(sheet)).toBeFocused();
});

test('"Back" and Escape ask only after a change', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Clases', exact: true }).click();
  const open = async () => {
    await page.getByRole('button', { name: 'Agregar clase' }).click();
    return page.getByRole('dialog');
  };
  const asking = page.getByText('¿Descartar los cambios?');
  let sheet = await open();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(asking).toBeHidden();

  sheet = await open();
  await hoursBox(sheet).fill('2');
  await page.goBack();
  await expect(asking).toBeVisible();
  await page.getByRole('button', { name: 'Seguir editando' }).click();
  await expect(hoursBox(sheet)).toHaveValue('2');
  await expect(page).toHaveURL(/\/clases$/);
  await page.keyboard.press('Escape');
  await expect(asking).toBeVisible();
  await page.getByRole('button', { name: 'Descartar cambios' }).click();
  await expect(sheet).toBeHidden();

  sheet = await open();
  await expect(hoursBox(sheet)).toHaveValue('');
});

test('save is off while the hours are checked, and one press saves a typed day', async ({
  page,
}) => {
  const previews: string[] = [];
  page.on(
    'request',
    (request) =>
      /classSessions\.preview/.test(request.url()) &&
      previews.push(request.url()),
  );
  const student = await makeStudent(page);
  const teacher = await makeTeacher(page);
  await buyOneHour(page, student.id);
  const sheet = await openSheet(page);
  const held: (() => Promise<void>)[] = [];
  let isHolding = true;
  await page.route(/classSessions\.preview/, (route) => {
    if (isHolding) held.push(() => route.continue());
    else route.continue();
  });
  await fill(sheet, { teacher, hours: '1', students: [student] });
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await expect(saveButton(sheet)).toBeDisabled();
  await expect(checking(sheet)).toBeVisible();
  isHolding = false;
  for (const release of held) await release();
  await expect(saveButton(sheet)).toBeEnabled();
  await expect(checking(sheet)).toBeHidden();

  const tomorrow = isoDay(new Date(Date.now() + 86_400_000));
  const [year, month, dayOfMonth] = tomorrow.split('-');
  await sheet
    .getByRole('textbox', { name: 'Fecha' })
    .fill(`${dayOfMonth}/${month}/${year}`);
  const asked = previews.length;
  await saveButton(sheet).click();
  await expect(sheet).toBeHidden();
  const [row, ...others] = await classesOf(page, teacher.id);
  expect(others).toEqual([]);
  expect(isoDay(new Date(row.date))).toBe(tomorrow);
  expect(previews.length).toBe(asked);
});

test('a person that the page knows is filled in', async ({ page }) => {
  const student = await makeStudent(page);
  const teacher = await makeTeacher(page);
  await page.goto(`/alumnos/${student.id}`);
  await page.getByRole('button', { name: 'Agregar clase' }).click();
  await expect(
    page
      .getByRole('dialog')
      .getByRole('button', { name: `Quitar a ${student.label}` }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.goto(`/profesores/${teacher.id}`);
  await page.getByRole('button', { name: 'Agregar clase' }).click();
  await expect(
    page
      .getByRole('dialog')
      .getByRole('combobox', { name: 'Profesor', exact: true }),
  ).toHaveValue(teacher.label);
});

test('an edit gives hours back and keeps an inactive price', async ({
  page,
}) => {
  const student = await makeStudent(page);
  const teacher = await makeTeacher(page);
  await buyOneHour(page, student.id);
  const description = `Precio ${teacher.lastName}`;
  const { result } = await (
    await post(page, 'rates.createHourRate', {
      type: 'TEACHER',
      description,
      rate: '500',
    })
  ).json();
  const teacherRateId: string = result.data.json.id;
  const date = instant('2099-03-05', '21:30');
  await post(
    page,
    'classSessions.create',
    {
      date: date.toISOString(),
      hours: '2',
      teacherId: teacher.id,
      teacherRateId,
      students: [{ studentId: student.id, rate: '1000' }],
    },
    ['date'],
  );
  await post(page, 'rates.deleteHourRate', { id: teacherRateId });

  await page.goto('/clases');
  await page
    .getByRole('listitem')
    .filter({ hasText: fullName(teacher) })
    .getByRole('button', { name: /^Editar la clase/ })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Hora', { exact: true })).toHaveValue('21:30');
  await expect(dialog.getByLabel('Horas', { exact: true })).toHaveValue('2');
  await expect(
    dialog.getByRole('button', { name: /05\/03\/2099/ }),
  ).toBeVisible();
  const price = dialog.getByLabel('Precio del profesor');
  await expect(price).toHaveValue(teacherRateId);
  await expect(price.locator('option:checked')).toContainText(description);

  const preview = page.waitForResponse(
    (response) =>
      /classSessions\.preview/.test(response.url()) &&
      decodeURIComponent(response.url()).includes('"hours":"0.5"'),
  );
  await dialog.getByLabel('Horas', { exact: true }).fill('0,5');
  const answer = await (await preview).json();
  const names = decodeURIComponent(
    new URL((await preview).url()).pathname.split('/api/trpc/')[1]!,
  ).split(',');
  expect(
    answer[names.indexOf('classSessions.preview')].result.data.json,
  ).toEqual([]);
  await expect(
    dialog.getByLabel(/^Precio por hora de la deuda de/),
  ).toBeHidden();
  await dialog.locator('button[type=submit]').click();
  await expect(dialog).toBeHidden();

  const [{ id }] = await classesOf(page, teacher.id);
  const saved = await read(page, 'classSessions.detail', { id });
  expect(saved).toMatchObject({
    date: date.toISOString(),
    teacherRateId,
    hours: '0.50',
    students: [{ id: student.id, debtHours: '0.00' }],
  });
  expect(
    Number((await read(page, 'students.single', { id: student.id })).balance),
  ).toBe(0.5);
});

for (const colorScheme of themes)
  test(`the sheet with a debt passes axe and fits 320 px, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const student = await makeStudent(page);
    const teacher = await makeTeacher(page);
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 700 });
      const sheet = await openSheet(page);
      await fill(sheet, { teacher, hours: '1', students: [student] });
      await expect(
        sheet.getByRole('region', { name: 'Horas que faltan' }),
      ).toBeVisible();
      await expect(saveButton(sheet)).toBeEnabled();
      await saveButton(sheet).click();
      await expect(
        sheet.getByText('Escribí el precio por hora.'),
      ).toBeVisible();
      await expectAccessible(page, '[role=dialog]');
      await expectNoSidewaysScroll(page);
    }
  });
