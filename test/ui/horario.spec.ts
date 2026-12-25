import { expect, test, type Page } from '@playwright/test';
import { hours, instant, times } from '../../src/format.ts';
import {
  answer,
  debt,
  makeClass,
  makeRow,
  makeStudent,
  makeTeacher,
  noDebt,
} from './api.ts';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  failOnPageFailures,
  themes,
} from './checks.ts';

/** A computer outside Argentina must still see the hour of Argentina. */
test.use({ timezoneId: 'Asia/Tokyo' });
failOnPageFailures();
/** The clock is Thursday 5 March 2099, 18:30 in Argentina. */
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(instant('2099-03-05', '18:30'));
});

type Row = Omit<ReturnType<typeof makeRow>, 'id'> & { id: string };
const showRows = (page: Page, data: Row[]) =>
  answer(
    page,
    'classSessions.range',
    data,
    data.map((_, i) => `${i}.date`),
  );
const schedule = (page: Page) => page.getByRole('region', { name: 'Horario' });
const bandOf = (page: Page, name: string) =>
  page.getByRole('region', { name: new RegExp(`^${name} \\d`) });
const head = (page: Page) =>
  schedule(page).locator(':scope > div[aria-hidden]');
const hoursOfHead = (page: Page) =>
  head(page).locator('span.absolute').allTextContents();

/** Thursday has a given class, one that runs and one to come, then one in the evening. */
const thursday = () => [
  makeRow(instant('2099-03-05', '08:00'), '1.00', [noDebt], true),
  makeRow(instant('2099-03-05', '18:00'), '1.00', []),
  makeRow(instant('2099-03-05', '20:00'), '2.00', [debt]),
];

test('the week of today has seven bands and asks for its own days', async ({
  page,
}) => {
  await showRows(page, thursday());
  const request = page.waitForRequest(/classSessions\.range/);
  await page.goto('/clases?vista=horario');
  const url = new URL((await request).url());
  const names = decodeURIComponent(url.pathname.split('/api/trpc/')[1]!).split(
    ',',
  );
  const input = JSON.parse(url.searchParams.get('input')!)[
    names.indexOf('classSessions.range')
  ].json;
  expect(input).toMatchObject({
    from: instant('2099-03-02').toISOString(),
    to: instant('2099-03-09').toISOString(),
  });
  const bands = page.getByRole('region', { name: /\d de marzo, / });
  await expect(bands).toHaveCount(7);
  await expect(bands.first()).toHaveAccessibleName(/^lunes 2 de marzo, /);
  await expect(bands.last()).toHaveAccessibleName(/^domingo 8 de marzo, /);
  await expect(bands.nth(3)).toHaveAccessibleName(
    'jueves 5 de marzo, 3 clases',
  );
  await expect(schedule(page).getByText('Hoy', { exact: true })).toHaveCount(1);
  await expect(bandOf(page, 'jueves').getByText('Hoy')).toBeVisible();
  await expect(bandOf(page, 'jueves')).toContainText(hours('4'));
});

test('a class shows its state, its debt and its payment', async ({ page }) => {
  await showRows(page, thursday());
  await page.goto('/clases?vista=horario');
  const band = bandOf(page, 'jueves');
  const given = band.getByRole('link', { name: /Dada/ });
  const running = band.getByRole('link', { name: /En curso/ });
  const coming = band.getByRole('link', { name: /Por dar/ });
  const share = (link: typeof given) =>
    link.locator('[data-slot=class-rule]').evaluate((rule) => {
      const inner = rule.firstElementChild!.getBoundingClientRect().width;
      return inner / rule.clientWidth;
    });
  expect(await share(given)).toBeCloseTo(1, 2);
  expect(await share(running)).toBeCloseTo(0.5, 2);
  expect(await share(coming)).toBe(0);
  await expect(coming).toHaveAccessibleName(/\(debe 2\sh\)/);
  await expect(coming.locator('mark')).toBeVisible();
  await expect(given).toHaveAccessibleName(/pagada al profesor/);
  await expect(running).not.toHaveAccessibleName(/pagada al profesor/);
});

test('the hours follow the classes, and midnight and the Sunday before stay out', async ({
  page,
}) => {
  await showRows(page, [
    makeRow(instant('2099-03-02', '07:00'), '1.00', [noDebt]),
    makeRow(instant('2099-03-06', '23:00'), '2.00', [noDebt]),
  ]);
  await page.goto('/clases?vista=horario');
  const friday = bandOf(page, 'viernes');
  await expect(friday.getByRole('link')).toHaveCount(1);
  const hoursList = await hoursOfHead(page);
  expect(hoursList[0]).toBe('7');
  expect(hoursList.at(-1)).toBe('23');
  await expect(friday.getByRole('link')).toContainText(
    times(instant('2099-03-06', '23:00'), '2.00'),
  );
  await expect(bandOf(page, 'sábado').getByRole('link')).toHaveCount(0);
  const [rule, track] = await friday.evaluate((band) => [
    band.querySelector('[data-slot=class-rule]')!.getBoundingClientRect().right,
    band.querySelector('ul')!.getBoundingClientRect().right,
  ]);
  expect(Math.abs(rule - track)).toBeLessThanOrEqual(1);

  await showRows(page, [
    makeRow(instant('2099-03-01', '23:00'), '9.00', [noDebt]),
  ]);
  await page.reload();
  await expect(bandOf(page, 'lunes')).toHaveAccessibleName(/, 0 clases$/);
  await expect(schedule(page).getByRole('link')).toHaveCount(0);
  expect(await hoursOfHead(page)).toEqual(
    Array.from({ length: 14 }, (_, i) => String(8 + i)),
  );
});

test('classes at one time stack, and the stack follows the width', async ({
  page,
}) => {
  const long = (lastName: string) => ({
    ...noDebt,
    name: 'María Candelaria Josefina',
    lastName,
  });
  const [first, second, later] = [
    makeRow(instant('2099-03-05', '10:00'), '4.00', [
      long('Fernández de Kirchner Ibarguren'),
      long('Rodríguez Larreta Zubizarreta'),
      long('Álvarez Rodríguez Echeverría'),
    ]),
    makeRow(instant('2099-03-05', '10:00'), '1.00', [noDebt]),
    makeRow(instant('2099-03-05', '16:00'), '1.00', [noDebt]),
  ] as const;
  await showRows(page, [first, second, later]);
  await page.goto('/clases?vista=horario');
  const links = bandOf(page, 'jueves').getByRole('link');
  await expect(links).toHaveCount(3);
  const boxes = async () => {
    const all = await links.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().toJSON()),
    );
    return all as { x: number; y: number; width: number; height: number }[];
  };
  const [a, b, c] = await boxes();
  expect(b!.y).toBeGreaterThanOrEqual(a!.y + a!.height);
  expect(c!.y).toBe(a!.y);
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect
    .poll(async () => {
      const [a2, b2] = await boxes();
      return [a2!.height > a!.height, b2!.y >= a2!.y + a2!.height];
    })
    .toEqual([true, true]);
});

test('a class opens its detail, and Escape keeps the view and the focus', async ({
  page,
}) => {
  const teacher = await makeTeacher(page);
  const student = await makeStudent(page);
  const made = await makeClass(page, teacher, student);
  const row = { ...makeRow(made.date, '2.00', [noDebt]), id: made.id };
  await showRows(page, [row]);
  await page.goto('/clases?vista=horario');
  const link = bandOf(page, 'jueves').getByRole('link');
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('dialog', { name: 'Clase', exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/vista=horario/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/vista=horario/);
  await expect(page).not.toHaveURL(/clase=/);
  await expect(link).toBeFocused();
});

test('"Horario" and "Lista" switch the view and keep the filter', async ({
  page,
}) => {
  const teacher = await makeTeacher(page);
  await page.goto(`/clases?profesor=${teacher.id}`);
  const filters = page.getByLabel('Profesor', { exact: true });
  await expect(filters).toBeVisible();
  const view = page.getByRole('radio', { name: 'Horario' });
  await view.focus();
  await page.keyboard.press('Space');
  await expect(schedule(page)).toBeVisible();
  await expect(filters).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`profesor=${teacher.id}`));
  await expect(view).toBeFocused();
  await page.getByRole('radio', { name: 'Lista' }).click();
  await expect(
    page.getByRole('region', { name: 'Lista de clases' }),
  ).toBeVisible();
  await expect(filters).toBeVisible();
  await page.goBack();
  await expect(schedule(page)).toBeVisible();

  await page.setViewportSize({ width: 1023, height: 900 });
  await page.goto('/clases?vista=horario');
  await expect(
    page.getByRole('region', { name: 'Lista de clases' }),
  ).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Horario' })).toHaveCount(0);
});

for (const colorScheme of themes)
  test(`the schedule passes axe and fits 1440 and 1024 px, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await showRows(page, [
      ...thursday(),
      makeRow(instant('2099-03-06', '23:00'), '2.00', [debt]),
    ]);
    for (const width of [1440, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/clases?vista=horario');
      await expect(bandOf(page, 'jueves').getByRole('link')).toHaveCount(3);
      await expect(bandOf(page, 'viernes').getByRole('link')).toHaveCount(1);
      await expectAccessible(page);
      await expectNoSidewaysScroll(page);
    }
  });
