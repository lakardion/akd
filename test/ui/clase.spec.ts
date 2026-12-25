import { expect, test, type Page } from '@playwright/test';
import { fullName, instant, isoDay } from '../../src/format.ts';
import { makeStudent, makeTeacher, post, read } from './api.ts';
import { failOnPageFailures } from './checks.ts';

/** A computer outside Argentina must still see and save the hour of Argentina. */
test.use({ timezoneId: 'Asia/Tokyo' });
failOnPageFailures();

const classesOf = async (page: Page, teacherId: string) =>
  (await read(page, 'classSessions.list', { teacherId })).classSessions;

test('a new class with a debt is saved on the Argentine hour', async ({
  page,
}) => {
  const student = await makeStudent(page);
  const teacher = await makeTeacher(page);
  await page.goto('/clases');
  await page.getByRole('button', { name: 'Agregar clase' }).click();
  const dialog = page.getByRole('dialog');

  await dialog.getByLabel('Profesor', { exact: true }).fill(teacher.lastName);
  await dialog.getByRole('option', { name: teacher.label }).click();
  await dialog.getByLabel('Precio del profesor').selectOption({ index: 1 });
  await dialog.getByLabel('Horas', { exact: true }).fill('1,5');
  await dialog.getByLabel('Alumnos').fill(student.lastName);
  await dialog.getByRole('option', { name: student.label }).click();

  const debt = dialog.getByLabel(/^Precio por hora de la deuda de/);
  await expect(debt).toHaveAccessibleName(
    `Precio por hora de la deuda de ${student.label} (1.50 h)`,
  );
  await debt.fill('1000');
  await dialog.locator('button[type=submit]').click();
  await expect(dialog).toBeHidden();

  const [row, ...others] = await classesOf(page, teacher.id);
  expect(others).toEqual([]);
  expect(row.date).toBe(instant(isoDay(), '08:00').toISOString());
  expect(row.students).toMatchObject([
    { id: student.id, debtHours: '1.50', debtAmount: '1500.00' },
  ]);
});

test('an edit gives hours back and keeps an inactive price', async ({
  page,
}) => {
  const student = await makeStudent(page);
  const teacher = await makeTeacher(page);
  const [studentRate] = (
    await read(page, 'rates.hourRates', {
      type: 'STUDENT',
    })
  ).filter((row: { rate: string }) => Number(row.rate) > 0);
  await post(
    page,
    'payments.create',
    {
      studentId: student.id,
      date: new Date().toISOString(),
      paymentMethod: 'CASH',
      purchase: { hourRateId: studentRate.id, hours: '1' },
    },
    ['date'],
  );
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
