import { expect, test, type Page } from '@playwright/test';
import type { Student } from '../../src/components/student-actions.tsx';
import {
  fullName,
  hours,
  hoursText,
  money,
  moneyText,
} from '../../src/format.ts';
import { answer, makeStudent, post, read } from './api.ts';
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
  (response) => isRefusing && /students\.single/.test(response.url()),
);

const list = (page: Page): Promise<Student[]> => read(page, 'students.list');
const paneOf = (page: Page) => page.locator('[data-slot=person-pane]');
const single = /students\.single/;

test('a student with a debt shows it, the coming part and the studies', async ({
  page,
}) => {
  const debtor = (await list(page)).find(
    (s) =>
      Number(s.debtHours) > 0 && Number(s.comingDebtAmount) > 0 && s.course,
  )!;
  await page.goto(`/alumnos/${debtor.id}`);
  const pane = paneOf(page);
  await expect(pane.getByText(money(debtor.debtAmount))).toBeVisible();
  await expect(pane.getByText(hours(debtor.debtHours))).toBeVisible();
  await expect(
    pane.getByText(
      `Incluye ${moneyText(debtor.comingDebtAmount)} de clases futuras`,
    ),
  ).toBeVisible();
  const studies = [debtor.course, debtor.faculty, debtor.university]
    .filter(Boolean)
    .join(' · ');
  await expect(pane.getByText(studies)).toBeVisible();
  await expect(
    pane.getByRole('button', { name: 'Cobrar deuda' }),
  ).toBeVisible();
});

test('hours in favor, and neither hours nor debt', async ({ page }) => {
  const saved = (await list(page)).find(
    (s) => Number(s.debtHours) === 0 && Number(s.balance) > 0,
  )!;
  await page.goto(`/alumnos/${saved.id}`);
  const pane = paneOf(page);
  await expect(pane.getByText('Horas a favor')).toBeVisible();
  await expect(pane.getByText(hours(saved.balance))).toBeVisible();
  await expect(
    pane.getByRole('button', { name: 'Registrar cobro' }),
  ).toBeVisible();

  const { id } = await makeStudent(page);
  await page.goto(`/alumnos/${id}`);
  await expect(pane.getByText(hours(0))).toBeVisible();
  await expect(
    pane.getByRole('button', { name: 'Registrar cobro' }),
  ).toBeVisible();
});

test('a debt and hours in favor show together', async ({ page }) => {
  const debtor = (await list(page)).find((s) => Number(s.debtHours) > 0)!;
  const both = { ...debtor, balance: '3.50' };
  await answer(page, 'students.single', both);
  await page.goto(`/alumnos/${debtor.id}`);
  const pane = paneOf(page);
  await expect(pane.getByText(money(debtor.debtAmount))).toBeVisible();
  await expect(
    pane.getByText(`Tiene ${hoursText(both.balance)} a favor`),
  ).toBeVisible();
});

test('an inactive student cannot get a class but can pay', async ({ page }) => {
  const { id } = await makeStudent(page);
  await post(page, 'students.active', { id, isActive: false });
  await page.goto(`/alumnos/${id}`);
  const pane = paneOf(page);
  const addClass = pane.getByRole('button', { name: 'Agregar clase' });
  await expect(addClass).toBeDisabled();
  await expect(addClass).toHaveAccessibleDescription(
    'Para agregar una clase, primero activá al alumno.',
  );
  await expect(
    pane.getByRole('button', { name: 'Registrar cobro' }),
  ).toBeEnabled();
  await expect(pane.getByText('Inactivo', { exact: true })).toBeVisible();

  await post(page, 'students.active', { id, isActive: true });
  await page.reload();
  await expect(addClass).toBeEnabled();
  await expect(pane.getByText('Inactivo', { exact: true })).toHaveCount(0);
});

test('a bad address and an unknown student say that it does not exist', async ({
  page,
}) => {
  isRefusing = true;
  for (const id of ['zzz', '00000000-0000-4000-8000-000000000000']) {
    await page.goto(`/alumnos/${id}`);
    await expect(page.getByText('El alumno no existe.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver alumnos' })).toBeVisible();
  }
  await page.getByRole('link', { name: 'Ver alumnos' }).click();
  await expect(page).toHaveURL(/\/alumnos$/);
});

test('"Reintentar" loads the page after a failed load', async ({ page }) => {
  const { id, label } = await makeStudent(page);
  await page.route(single, (route) => route.abort());
  await page.goto(`/alumnos/${id}`);
  const pane = paneOf(page);
  await expect(pane.getByRole('alert')).toBeVisible();
  await page.unroute(single);
  await pane.getByRole('button', { name: 'Reintentar' }).click();
  await expect(pane.getByRole('heading', { level: 1 })).toHaveText(label);
  await expect(pane.getByRole('alert')).toHaveCount(0);
});

test('on a phone the two buttons stay at the top while the page scrolls', async ({
  page,
}) => {
  const { id } = await makeStudent(page);
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto(`/alumnos/${id}`);
  const pane = paneOf(page);
  const buttons = [
    pane.getByRole('button', { name: 'Registrar cobro' }),
    pane.getByRole('button', { name: 'Agregar clase' }),
  ];
  await expect(buttons[0]!).toBeVisible();
  await page.locator('#historial').evaluate((history) => {
    history.style.minHeight = '3000px';
  });
  await page.locator('main').evaluate((main) => main.scrollTo(0, 3000));
  const top = (await page.locator('main').boundingBox())!.y;
  for (const button of buttons) {
    await expect(button).toBeInViewport();
    expect((await button.boundingBox())!.y - top).toBeLessThan(40);
  }
});

test('on a desktop the pane stays in view while the history scrolls', async ({
  page,
}) => {
  const { id } = await makeStudent(page);
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.goto(`/alumnos/${id}`);
  const heading = paneOf(page).getByRole('heading', { level: 1 });
  await expect(heading).toBeVisible();
  await page.locator('#historial').evaluate((history) => {
    history.style.minHeight = '3000px';
  });
  await page.locator('main').evaluate((main) => main.scrollTo(0, 3000));
  await expect(heading).toBeInViewport();
});

test('a failed refresh keeps the old data with the error above it', async ({
  page,
}) => {
  const debtor = (await list(page)).find((s) => Number(s.debtHours) > 0)!;
  await page.goto(`/alumnos/${debtor.id}`);
  const pane = paneOf(page);
  await expect(pane.getByText(money(debtor.debtAmount))).toBeVisible();
  await page.route(single, (route) => route.abort());
  await page.evaluate(() =>
    window.dispatchEvent(new Event('visibilitychange')),
  );
  await expect(pane.getByRole('alert')).toBeVisible();
  await expect(pane.getByText(money(debtor.debtAmount))).toBeVisible();
  await page.unroute(single);
  await pane.getByRole('button', { name: 'Reintentar' }).click();
  await expect(pane.getByRole('alert')).toHaveCount(0);
  await expect(pane.getByText(money(debtor.debtAmount))).toBeVisible();
});

test('on a phone the sticky actions do not hide a focused control', async ({
  page,
}) => {
  const { id } = await makeStudent(page);
  await post(page, 'students.active', { id, isActive: false });
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto(`/alumnos/${id}`);
  const previous = page.locator('#historial').getByRole('button', {
    name: 'Mes anterior',
  });
  await expect(previous).toBeVisible();
  await page.locator('#historial').evaluate((history) => {
    history.style.minHeight = '3000px';
  });
  const addClass = paneOf(page).getByRole('button', { name: 'Agregar clase' });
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
  const bar = (await addClass.locator('..').boundingBox())!;
  expect((await previous.boundingBox())!.y).toBeGreaterThanOrEqual(
    bar.y + bar.height,
  );
});

for (const colorScheme of themes)
  test(`the pane passes axe and fits 320 px with a long name, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const debtor = (await list(page)).find((s) => Number(s.debtHours) > 0)!;
    const lastName = `Larga${'x'.repeat(50)}`;
    const long = { name: 'Prueba', lastName };
    const created = await post(page, 'students.create', long);
    const { id } = (await created.json()).result.data.json;
    const inactive = await makeStudent(page);
    await post(page, 'students.active', {
      id: inactive.id,
      isActive: false,
    });
    for (const size of [
      { width: 1440, height: 900 },
      { width: 320, height: 700 },
    ]) {
      await page.setViewportSize(size);
      for (const [student, label] of [
        [debtor.id, fullName(debtor)],
        [id, fullName(long)],
        [inactive.id, inactive.label],
      ]) {
        await page.goto(`/alumnos/${student}`);
        await expect(
          paneOf(page).getByRole('heading', { level: 1 }),
        ).toHaveText(label!);
        await expectAccessible(page, '[data-slot=person-pane]');
        await expectNoSidewaysScroll(page);
      }
    }
  });
