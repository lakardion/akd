import { expect, test, type Page, type Route } from '@playwright/test';
import { hours, instant, isoDay, money, times } from '../../src/format.ts';
import { addDays } from '../../src/schedule.ts';
import {
  answer,
  debt,
  makeClass,
  makeRow,
  makeStudent,
  makeTeacher,
  noDebt,
  post,
  read,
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
  await page.goto(`/clases?vista=lista&profesor=${teacher.id}`);
  const filters = page.getByLabel('Profesor', { exact: true });
  await expect(filters).toBeVisible();
  await expect(filters).toHaveValue(teacher.id);
  const view = page.getByRole('radio', { name: 'Horario' });
  await view.focus();
  await page.keyboard.press('Space');
  await expect(schedule(page)).toBeVisible();
  await expect(filters).toBeVisible();
  await expect(filters).toHaveValue(teacher.id);
  await expect(page).toHaveURL(new RegExp(`profesor=${teacher.id}`));
  await expect(page).not.toHaveURL(/vista=/);
  await expect(view).toBeFocused();
  await page.getByRole('radio', { name: 'Lista' }).click();
  await expect(page).toHaveURL(/vista=lista/);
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
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/clases?vista=horario');
    await page
      .getByRole('button', { name: '2 al 8 de marzo. Ir a una fecha' })
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectAccessible(page, '[role=dialog]');
    await page.keyboard.press('Escape');
    await showRows(page, []);
    await page.goto('/clases?vista=horario');
    await expect(
      page.getByText('No hay clases del 2 al 8 de marzo.'),
    ).toBeVisible();
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
  });

/** The heads, the band of a day and the scroll of `main`, from the section "Horario". */
const tops = (page: Page, name: string) =>
  page.evaluate((name) => {
    const section = document.querySelector('section[aria-label=Horario]');
    const rowBox = section?.querySelector(':scope > div[aria-hidden]');
    const band = [...(section?.querySelectorAll('section') ?? [])].find((box) =>
      box.getAttribute('aria-label')?.startsWith(name),
    );
    if (!section || !rowBox || !band) return null;
    const rect = (box: Element | null) => box!.getBoundingClientRect();
    const main = document.querySelector('main')!;
    const row = rect(rowBox);
    return {
      mainTop: rect(main).top,
      scrolled: main.scrollTop,
      headTop: rect(section.parentElement!.firstElementChild).top,
      headBottom: rect(section.parentElement!.firstElementChild).bottom,
      rowTop: row.top,
      rowBottom: row.bottom,
      bandTop: rect(band).top,
    };
  }, name);
/** The page head is at the top, the hours sit under it and the band of the day sits under the hours. */
const expectOpenAt = (page: Page, name = 'jueves') =>
  expect
    .poll(async () => {
      const t = await tops(page, name);
      return (
        t && [
          Math.abs(t.headTop - t.mainTop) <= 1,
          Math.abs(t.rowTop - t.headBottom) <= 1,
          Math.abs(t.bandTop - t.rowBottom) <= 1,
          t.scrolled > 0,
        ]
      );
    })
    .toEqual([true, true, true, true]);
const twoFrames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
/** The calendar is open and the focus is on a day in it. */
const expectCalendarFocused = async (page: Page) => {
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('[role=dialog] :focus')).toHaveCount(1);
};
const scrollTop = (page: Page) =>
  page.locator('main').evaluate((main) => main.scrollTop);
const weekRows = () => [
  makeRow(instant('2099-03-02', '09:00'), '1.00', [noDebt]),
  ...thursday(),
  makeRow(instant('2099-03-06', '10:00'), '1.00', [noDebt]),
  makeRow(instant('2099-03-07', '10:00'), '1.00', [noDebt]),
  makeRow(instant('2099-03-08', '10:00'), '1.00', [noDebt]),
];

test('the schedule opens at today with its heads in view, and "Lista" opens at its top', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await showRows(page, weekRows());
  const listRows = Array.from({ length: 30 }, () =>
    makeRow(instant('2099-03-05', '10:00'), '1.00', [noDebt]),
  );
  await answer(
    page,
    'classSessions.list',
    { classSessions: listRows, nextCursor: null },
    listRows.map((_, i) => `classSessions.${i}.date`),
  );
  await page.goto('/clases?vista=horario');
  await expectOpenAt(page);

  await page.getByRole('radio', { name: 'Lista' }).click();
  await expect(
    page
      .getByRole('region', { name: 'Lista de clases' })
      .getByRole('row')
      .nth(1),
  ).toBeVisible();
  expect(await scrollTop(page)).toBe(0);
  await page.getByRole('radio', { name: 'Horario' }).click();
  await expectOpenAt(page);

  await page.locator('main').evaluate((main) => (main.scrollTop = 0));
  await page.getByRole('link', { name: 'Alumnos', exact: true }).click();
  await expect(page).toHaveURL(/\/alumnos/);
  await page.route(/classSessions\.range/, () => {});
  await page.goBack();
  await expectOpenAt(page);
});

test('the head keeps its height when the totals come, so the schedule opens at today', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  /** A long amount, so that the totals need more room than their dashes. */
  const big = { ...debt, debtAmount: '99999999999.99' };
  await showRows(page, [
    ...weekRows(),
    makeRow(instant('2099-03-05', '12:00'), '1.00', [big]),
  ]);
  let open = () => {};
  const held = new Promise<void>((resolve) => (open = resolve));
  await page.route(/classSessions\.range/, async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto('/clases');
  await expect(fact(page, 'Clases')).toHaveText('—');
  const headHeight = () =>
    page.evaluate(
      () =>
        document
          .querySelector('section[aria-label=Horario]')!
          .parentElement!.firstElementChild!.getBoundingClientRect().height,
    );
  const before = await headHeight();
  open();
  await expect(fact(page, 'Clases')).not.toHaveText('—');
  expect(await headHeight()).toBe(before);
  await expectOpenAt(page);
});

test('a link that a head covers comes out from under the heads on focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await showRows(page, weekRows());
  await page.goto('/clases?vista=horario');
  await expectOpenAt(page);
  const link = bandOf(page, 'jueves').getByRole('link').first();
  const { rowBottom } = (await tops(page, 'jueves'))!;
  const linkTop = () => link.evaluate((el) => el.getBoundingClientRect().top);
  const by = (await linkTop()) - (rowBottom - 40);
  await page.locator('main').evaluate((main, by) => (main.scrollTop += by), by);
  await link.focus();
  await expect
    .poll(async () => Math.abs((await linkTop()) - rowBottom))
    .toBeLessThanOrEqual(1);
});

test('the line of now stands at the time of day, and only today has it', async ({
  page,
}) => {
  await showRows(page, thursday());
  await page.goto('/clases?vista=horario');
  const now = schedule(page).locator('[data-slot=now]');
  await expect(now).toHaveCount(1);
  await expect(bandOf(page, 'jueves').locator('[data-slot=now]')).toHaveCount(
    1,
  );
  const link = bandOf(page, 'jueves').getByRole('link', { name: /En curso/ });
  const [line, rule] = await Promise.all([
    now.boundingBox(),
    link.locator('[data-slot=class-rule]').boundingBox(),
  ]);
  expect(
    Math.abs(line!.x + line!.width / 2 - (rule!.x + rule!.width / 2)),
  ).toBeLessThanOrEqual(2);

  await page.clock.setFixedTime(instant('2099-03-05', '03:00'));
  await page.reload();
  await expect(bandOf(page, 'jueves').getByRole('link')).toHaveCount(3);
  await expect(now).toHaveCount(0);
});

test('the schedule follows the clock each minute', async ({ page }) => {
  await page.clock.install({ time: new Date('2099-03-05T19:59:30-03:00') });
  await showRows(page, thursday());
  await page.goto('/clases?vista=horario');
  const evening = bandOf(page, 'jueves').getByRole('link', { name: /20:00/ });
  const line = schedule(page).locator('[data-slot=now]');
  await expect(evening).toHaveAccessibleName(/Por dar/);
  const before = (await line.boundingBox())!.x;
  await page.clock.runFor('01:00');
  await expect(evening).toHaveAccessibleName(/En curso/);
  expect((await line.boundingBox())!.x).toBeGreaterThan(before);
});

for (const colorScheme of themes)
  test(`the schedule shows a skeleton that fits 1024 px while the week loads, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.route(/classSessions\.range/, () => {});
    await page.goto('/clases?vista=horario');
    await expect(
      schedule(page).getByRole('status').filter({ hasText: 'Cargando' }),
    ).toBeVisible();
    await expect(
      page.getByRole('region', { name: /\d de marzo, / }),
    ).toHaveCount(0);
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
  });

test('a failed load says so, and the retry keeps the focus in the schedule', async ({
  page,
}) => {
  await showRows(page, thursday());
  const abort = (route: Route) => route.abort();
  await page.route(/classSessions\.range/, abort);
  await page.goto('/clases?vista=horario');
  const retry = schedule(page).getByRole('button', { name: 'Reintentar' });
  await expect(schedule(page).getByRole('alert')).toBeVisible({
    timeout: 15_000,
  });
  await page.unroute(/classSessions\.range/, abort);
  await retry.click();
  await expect(bandOf(page, 'jueves').getByRole('link')).toHaveCount(3);
  await expect(schedule(page)).toBeFocused();
});

const steps = (page: Page, name = 'Semana') =>
  page.getByRole('group', { name });
const dayOf = (page: Page) => new URL(page.url()).searchParams.get('dia');

test('/clases opens the schedule from 1024 px up and the list below', async ({
  page,
}) => {
  await showRows(page, thursday());
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/clases');
    await expect(schedule(page)).toBeVisible();
  }
  await page.setViewportSize({ width: 1023, height: 900 });
  await page.goto('/clases');
  await expect(
    page.getByRole('region', { name: 'Lista de clases' }),
  ).toBeVisible();
});

test('the steps move by a week by keyboard, "Hoy" and "Back" work, and the filter stays', async ({
  page,
}) => {
  const [teacher] = await read(page, 'teachers.list');
  await showRows(page, thursday());
  await page.goto(`/clases?profesor=${teacher.id}`);
  const group = steps(page);
  const today = group.getByRole('button', { name: 'Hoy' });
  await expect(group).toContainText('2 al 8 de marzo');
  await expect(today).toHaveAttribute('aria-disabled', 'true');
  const next = group.getByRole('button', { name: 'Semana siguiente' });
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/dia=2099-03-09/);
  await expect(group).toContainText('9 al 15 de marzo');
  await expect(bandOf(page, 'lunes')).toHaveAccessibleName(/^lunes 9 de marzo/);
  await expect(next).toBeFocused();
  const previous = group.getByRole('button', { name: 'Semana anterior' });
  await previous.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => dayOf(page)).toBeNull();
  await expect(today).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/dia=2099-02-23/);
  await expect(group).toContainText('23 de febrero al 1 de marzo');
  await today.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => dayOf(page)).toBeNull();
  await expect(today).toHaveAttribute('aria-disabled', 'true');
  await expect(today).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/dia=2099-02-23/);
  await page.getByRole('radio', { name: 'Lista' }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get('dia') === '2099-02-23' &&
      url.searchParams.get('profesor') === teacher.id &&
      url.searchParams.get('vista') === 'lista',
  );
});

test('the schedule opens at the chosen day, and "Hoy" goes back to today', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await showRows(page, weekRows());
  await page.goto('/clases?dia=2099-03-03');
  await expectOpenAt(page, 'martes');
  await steps(page).getByRole('button', { name: 'Hoy' }).click();
  await expectOpenAt(page, 'jueves');
});

test('the list ends at the day, "Ver todas" brings every class back and the list keeps the focus', async ({
  page,
}) => {
  const day = isoDay();
  await page.goto(`/clases?vista=lista&dia=${day}`);
  const rows = page.locator('tbody tr');
  const shown = () =>
    rows.evaluateAll((trs) =>
      trs.map((tr) =>
        new URL(tr.querySelector('a')!.href).searchParams.get('clase'),
      ),
    );
  const idsOf = async (input: object = {}, dates?: string[]) =>
    (
      (await read(page, 'classSessions.list', input, dates)).classSessions as {
        id: string;
      }[]
    ).map((row) => row.id);
  const until = await idsOf({ until: instant(addDays(day, 1)) }, ['until']);
  const every = await idsOf();
  expect(until).not.toEqual(every);
  await expect.poll(shown).toEqual(until);
  await page.getByRole('button', { name: 'Ver todas' }).click();
  await expect.poll(() => dayOf(page)).toBeNull();
  await expect.poll(shown).toEqual(every);
  await expect(
    page.getByRole('region', { name: 'Lista de clases' }),
  ).toBeFocused();
});

test('the steps of the list move the last day by a week', async ({ page }) => {
  await page.goto('/clases?vista=lista');
  const group = steps(page, 'Fecha');
  await expect(group).toContainText('Todas las clases');
  await group.getByRole('button', { name: 'Una semana antes' }).click();
  await expect(page).toHaveURL(/dia=2099-02-26/);
  await expect(group).toContainText('Hasta el jue 26/02');
  await group.getByRole('button', { name: 'Una semana después' }).click();
  await expect(page).toHaveURL(/dia=2099-03-05/);
  await group.getByRole('button', { name: 'Una semana antes' }).click();
  await expect(page).toHaveURL(/dia=2099-02-26/);
  const today = group.getByRole('button', { name: 'Hoy' });
  await expect(today).not.toHaveAttribute('aria-disabled', 'true');
  await today.click();
  await expect(page).toHaveURL(/dia=2099-03-05/);
  await expect(group).toContainText('Hasta el jue 05/03');
  await expect(today).toHaveAttribute('aria-disabled', 'true');

  await page.goto('/clases?vista=lista');
  const jump = group.getByRole('button', {
    name: 'Todas las clases. Ir a una fecha',
  });
  await jump.focus();
  await page.keyboard.press('Enter');
  await expectCalendarFocused(page);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/dia=2099-03-05/);
  await expect(group).toContainText('Hasta el jue 05/03');
});

test('a list with no class up to the day says so, and "Limpiar filtros" drops the day', async ({
  page,
}) => {
  await page.goto('/clases?vista=lista&dia=2001-01-01');
  await expect(
    page.getByText('Ninguna clase coincide con los filtros.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect.poll(() => dayOf(page)).toBeNull();
  await expect(page.locator('tbody tr').first()).toBeVisible();
});

for (const dia of ['1999-12-31', '2099-02-30', 'x'])
  test(`a bad day, ${dia}, shows this week`, async ({ page }) => {
    await showRows(page, thursday());
    await page.goto(`/clases?dia=${dia}`);
    await expect(steps(page)).toContainText('2 al 8 de marzo');
    await expect(bandOf(page, 'jueves')).toBeVisible();
  });

for (const colorScheme of themes)
  test(`a phone says that the list ends at a day, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/clases');
    await expect(page.getByRole('heading', { name: 'Clases' })).toBeVisible();
    await expect(steps(page, 'Fecha')).toHaveCount(0);
    await page.goto('/clases?dia=2099-03-05');
    await expect(steps(page, 'Fecha')).toContainText('Hasta el jue 05/03');
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const [before, after] = await Promise.all(
        ['Una semana antes', 'Una semana después'].map(
          async (name) =>
            (await steps(page, 'Fecha')
              .getByRole('button', { name })
              .boundingBox())!.y,
        ),
      );
      expect(before).toBe(after);
    }
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'Ver todas' }).click();
    await expect(steps(page, 'Fecha')).toHaveCount(0);
    await expect.poll(() => dayOf(page)).toBeNull();
  });

const studentField = (page: Page) =>
  page.getByRole('combobox', { name: 'Alumno', exact: true });
const payField = (page: Page) =>
  page.getByRole('combobox', { name: 'Pago al profesor', exact: true });
const fact = (page: Page, label: string) =>
  page.locator('dl > div').filter({ hasText: label }).locator('dd');
const noMatch = 'Ninguna clase de la semana coincide con los filtros.';

test('the date button jumps by keyboard, and today leaves no day in the address', async ({
  page,
}) => {
  const [teacher] = await read(page, 'teachers.list');
  await showRows(page, thursday());
  await page.goto(`/clases?profesor=${teacher.id}`);
  const jump = steps(page).getByRole('button', {
    name: '2 al 8 de marzo. Ir a una fecha',
  });
  await jump.focus();
  await page.keyboard.press('Enter');
  await expectCalendarFocused(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get('dia') === '2099-03-06' &&
      url.searchParams.get('profesor') === teacher.id,
  );
  await expect(jump).toBeFocused();
  await page.keyboard.press('Enter');
  await expectCalendarFocused(page);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect.poll(() => dayOf(page)).toBeNull();
  await expect(jump).toBeFocused();
});

test('the totals follow the teacher, the student and the payment filter', async ({
  page,
}) => {
  const teacher = await makeTeacher(page);
  const [a, b] = [await makeStudent(page), await makeStudent(page)];
  const made = [
    await makeClass(page, teacher, a, instant('2099-03-03', '10:00')),
    await makeClass(page, teacher, b, instant('2099-03-04', '10:00')),
  ];
  try {
    await page.goto(`/clases?profesor=${teacher.id}`);
    await expect(fact(page, 'Clases')).toHaveText('2');
    await expect(fact(page, 'Horas')).toHaveText(hours(4));
    await expect(fact(page, 'Deuda de la semana')).toContainText(money(4000));
    await studentField(page).pressSequentially(a.lastName);
    await page.getByRole('option', { name: a.label }).click();
    await expect(fact(page, 'Clases')).toHaveText('1');
    await expect(fact(page, 'Horas')).toHaveText(hours(2));
    await expect(fact(page, 'Deuda de la semana')).toContainText(money(2000));
    await payField(page).selectOption('pagada');
    await expect(fact(page, 'Clases')).toHaveText('0');
    await expect(page.getByText(noMatch)).toBeVisible();
  } finally {
    for (const { id } of made) await post(page, 'classSessions.delete', { id });
    await post(page, 'teachers.delete', { id: teacher.id });
  }
});

test('with a student the debt is the one of that student only', async ({
  page,
}) => {
  const [teacher] = await read(page, 'teachers.list');
  const a = await makeStudent(page);
  const row = makeRow(instant('2099-03-05', '18:00'), '2.00', [
    { ...debt, debtAmount: '1000.00' },
    { ...debt, debtAmount: '5000.00' },
  ]);
  row.students[0]!.id = a.id as (typeof row.students)[0]['id'];
  await showRows(page, [row]);
  await page.goto(`/clases?profesor=${teacher.id}`);
  await expect(fact(page, 'Deuda de la semana')).toContainText(money(6000));
  await page.goto(`/clases?profesor=${teacher.id}&alumno=${a.id}`);
  await expect(fact(page, 'Deuda de la semana')).toContainText(money(1000));
});

test('an empty week says so, keeps its seven bands and opens at its top', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await showRows(page, []);
  await page.goto('/clases');
  const text = page.getByText('No hay clases del 2 al 8 de marzo.');
  await expect(text).toBeInViewport();
  await expect(page.getByRole('region', { name: /de marzo, / })).toHaveCount(7);
  await expect(fact(page, 'Clases')).toHaveText('0');
  await expect(fact(page, 'Deuda de la semana')).toHaveText(money(0));
  await twoFrames(page);
  expect(await scrollTop(page)).toBe(0);
});

test('a filter with no match comes into view under the heads', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await showRows(page, weekRows());
  await page.goto('/clases');
  await expectOpenAt(page);
  await showRows(page, []);
  await payField(page).selectOption('pagada');
  const text = page.getByText(noMatch);
  await expect(text).toBeVisible();
  await expect(text).toBeInViewport();
  await expect
    .poll(async () => {
      const t = await tops(page, 'jueves');
      return (await text.boundingBox())!.y >= t!.headBottom - 1;
    })
    .toBe(true);
});

test('"Limpiar filtros" of a week with no match keeps the day and the focus', async ({
  page,
}) => {
  const [teacher] = await read(page, 'teachers.list');
  await page.goto(`/clases?dia=2099-03-10&profesor=${teacher.id}`);
  await expect(page.getByText(noMatch)).toBeVisible();
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(page).toHaveURL(
    (url) =>
      !url.searchParams.has('profesor') &&
      url.searchParams.get('dia') === '2099-03-10',
  );
  await expect(page.getByText(noMatch)).toHaveCount(0);
  await expect(schedule(page)).toBeFocused();
});

test('an old week is dimmed while the next one loads, also after a failed load', async ({
  page,
}) => {
  await showRows(page, weekRows());
  let mode: 'pass' | 'hold' | 'fail' = 'pass';
  let open = () => {};
  let held = Promise.resolve();
  let aborted = 0;
  const hold = () => {
    mode = 'hold';
    held = new Promise<void>((resolve) => (open = resolve));
  };
  await page.route(/classSessions\.range/, async (route) => {
    if (mode === 'hold') await held;
    if (mode === 'fail') {
      aborted++;
      return route.abort();
    }
    return route.fallback();
  });
  await page.goto('/clases');
  await expect(bandOf(page, 'lunes')).toHaveAccessibleName(/^lunes 2 de marzo/);
  const status = schedule(page).locator('p[role=status]');
  await expect(status).toHaveText('7 clases en la semana');
  hold();
  await steps(page).getByRole('button', { name: 'Semana siguiente' }).click();
  await expect(schedule(page)).toHaveCSS('opacity', '0.6');
  await expect(bandOf(page, 'lunes')).toHaveAccessibleName(/^lunes 2 de marzo/);
  await expect(fact(page, 'Clases')).toHaveText('—');
  await expect(status).toHaveText('');
  await expect(steps(page)).toContainText('9 al 15 de marzo');
  mode = 'fail';
  open();
  await expect(schedule(page).getByRole('alert')).toBeVisible({
    timeout: 15_000,
  });
  await expect.poll(() => aborted).toBeGreaterThanOrEqual(2);
  hold();
  await schedule(page).getByRole('button', { name: 'Reintentar' }).click();
  await expect(schedule(page)).toHaveCSS('opacity', '0.6');
  await expect(bandOf(page, 'lunes')).toHaveAccessibleName(/^lunes 2 de marzo/);
  await expect(page.getByText(/^No hay clases del/)).toHaveCount(0);
  await expect(status).toHaveText('');
  mode = 'pass';
  open();
  await expect(schedule(page)).toHaveCSS('opacity', '1');
  await expect(status).toHaveText('0 clases en la semana');
  await expect(bandOf(page, 'lunes')).toHaveAccessibleName(/^lunes 9 de marzo/);
});

test('a filter keeps the scroll of the schedule', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await showRows(page, weekRows());
  await page.goto('/clases');
  await expectOpenAt(page);
  await page.locator('main').evaluate((main) => (main.scrollTop = 0));
  const loaded = page.waitForResponse(/classSessions\.range/);
  await payField(page).selectOption('impaga');
  await loaded;
  await expect(schedule(page)).toHaveCSS('opacity', '1');
  await twoFrames(page);
  expect(await scrollTop(page)).toBe(0);
});
