import { expect, test, type Page, type Route } from '@playwright/test';
import {
  fullName,
  hours,
  instant,
  isoDay,
  money,
  times,
} from '../../src/format.ts';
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
const slot = (page: Page, at: string) => page.locator(`[data-at="${at}"]`);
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
  /** The slots lie under the classes, so a click on a class still reaches it. */
  await link.click();
  await expect(
    page.getByRole('dialog', { name: 'Clase', exact: true }),
  ).toBeVisible();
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
  await expect(schedule(page)).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Horario' })).toBeVisible();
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
      /** A slot covers a half hour from 1280 px up, and an hour below. */
      await expect(page.locator('[data-at]')).toHaveCount(
        7 * 16 * (width === 1440 ? 2 : 1),
      );
      await expectAccessible(page);
      await expectNoSidewaysScroll(page);
    }
    /** A label opens to the right of a slot in the first half of the axis and to the left in the second. */
    for (const at of ['2099-03-04 10:00', '2099-03-04 20:00']) {
      await slot(page, at).focus();
      await expect(slot(page, at).locator('span')).toBeVisible();
      await expectAccessible(page);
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

test('/clases opens the schedule at every width', async ({ page }) => {
  await showRows(page, thursday());
  for (const width of [1440, 1024, 1023, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/clases');
    await expect(schedule(page)).toBeVisible();
    await expect(dayRegion(page).first()).toBeVisible();
  }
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
    await page.goto('/clases?vista=lista');
    await expect(page.getByRole('heading', { name: 'Clases' })).toBeVisible();
    await expect(steps(page, 'Fecha')).toContainText('Todas las clases');
    await page.goto('/clases?vista=lista&dia=2099-03-05');
    await expect(steps(page, 'Fecha')).toContainText('Hasta el jue 05/03');
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const tops = await Promise.all(
        ['Una semana antes', 'Una semana después', 'Hoy'].map(
          async (name) =>
            (await steps(page, 'Fecha')
              .getByRole('button', { name })
              .boundingBox())!.y,
        ),
      );
      expect(new Set(tops).size).toBe(1);
    }
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'Ver todas' }).click();
    await expect(steps(page, 'Fecha')).toContainText('Todas las clases');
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
  const text = page.getByText(
    'No hay clases del 2 al 8 de marzo. Elegí un hueco para agregar una.',
  );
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

/** The week of Wednesday 8 April 2099 has no class, and the clock stays on 5 March. */
const emptyWeek = '/clases?dia=2099-04-08';
const focusedSlot = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute('data-at') ?? null);

test('one slot is in the tab order, and the arrow keys move between slots', async ({
  page,
}) => {
  await page.goto(emptyWeek);
  await expect(page.locator('[data-at]')).toHaveCount(7 * 2 * 14);
  await expect(page.locator('[data-at][tabindex="0"]')).toHaveCount(1);
  await payField(page).focus();
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('button', {
      name: 'Agregar clase el miércoles 8 de abril a las 08:00',
    }),
  ).toBeFocused();
  await page.keyboard.press('Tab');
  expect(await focusedSlot(page)).toBeNull();
  await page.keyboard.press('Shift+Tab');
  expect(await focusedSlot(page)).toBe('2099-04-08 08:00');
  await page.keyboard.press('ArrowRight');
  expect(await focusedSlot(page)).toBe('2099-04-08 08:30');
  await page.keyboard.press('ArrowDown');
  await expect(
    page.getByRole('button', {
      name: 'Agregar clase el jueves 9 de abril a las 08:30',
    }),
  ).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  expect(await focusedSlot(page)).toBe('2099-04-09 08:30');
});

test('a move past the edge of the week keeps the focus', async ({ page }) => {
  await page.goto(emptyWeek);
  for (const [at, key] of [
    ['2099-04-06 08:00', 'ArrowLeft'],
    ['2099-04-06 21:30', 'ArrowRight'],
    ['2099-04-06 10:00', 'ArrowUp'],
    ['2099-04-12 10:00', 'ArrowDown'],
  ] as const) {
    await slot(page, at).focus();
    await expect(slot(page, at)).toBeFocused();
    await page.keyboard.press(key);
    expect(await focusedSlot(page)).toBe(at);
  }
  /** A key with a modifier is not a move. */
  await slot(page, '2099-04-06 10:00').focus();
  await page.keyboard.press('Alt+ArrowRight');
  expect(await focusedSlot(page)).toBe('2099-04-06 10:00');
});

test('a slot opens the form at its hour, and the save keeps the focus on it', async ({
  page,
}) => {
  const teachers = await read(page, 'teachers.list');
  const teacher = teachers.find((t: { isActive: boolean }) => t.isActive);
  await page.goto(emptyWeek);
  const at = '2099-04-09 08:30';
  await slot(page, at).focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Agregar clase' });
  await expect(sheet.getByRole('textbox', { name: 'Fecha' })).toHaveValue(
    '09/04/2099',
  );
  await expect(
    sheet.getByRole('textbox', { name: 'Hora de inicio' }),
  ).toHaveValue('08:30');
  await sheet
    .getByRole('combobox', { name: 'Profesor', exact: true })
    .fill(teacher.lastName);
  await sheet.getByRole('option', { name: fullName(teacher) }).click();
  await sheet
    .getByRole('combobox', { name: 'Precio del profesor por hora' })
    .selectOption({ index: 1 });
  await sheet.getByRole('textbox', { name: 'Duración (h)' }).fill('1');
  await sheet.getByRole('button', { name: 'Guardar clase' }).click();
  try {
    await expect(sheet).toBeHidden();
    await expect(bandOf(page, 'jueves').getByRole('link')).toHaveCount(1);
    await expect(bandOf(page, 'jueves').getByRole('link')).toContainText(
      '08:30',
    );
    await expect(slot(page, at)).toBeFocused();
  } finally {
    const made = await read(
      page,
      'classSessions.range',
      { from: instant('2099-04-09'), to: instant('2099-04-10') },
      ['from', 'to'],
    );
    for (const { id } of made) await post(page, 'classSessions.delete', { id });
  }
});

test('a click on empty space opens the form at the slot under the pointer', async ({
  page,
}) => {
  await showRows(page, thursday());
  await page.goto('/clases?vista=horario');
  await expect(bandOf(page, 'jueves').getByRole('link')).toHaveCount(3);
  await slot(page, '2099-03-05 12:30').click();
  const sheet = page.getByRole('dialog', { name: 'Agregar clase' });
  await expect(sheet.getByRole('textbox', { name: 'Fecha' })).toHaveValue(
    '05/03/2099',
  );
  await expect(
    sheet.getByRole('textbox', { name: 'Hora de inicio' }),
  ).toHaveValue('12:30');
});

test('the label of a slot comes into view under the heads', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await showRows(page, weekRows());
  await page.goto('/clases?vista=horario');
  await expectOpenAt(page);
  const at = '2099-03-04 10:00';
  const label = slot(page, at).locator('span');
  const labelTop = () => label.evaluate((el) => el.getBoundingClientRect().top);
  const labelIsInView = async () => {
    const { rowBottom } = (await tops(page, 'miércoles'))!;
    const box = await label.boundingBox();
    return box!.y >= rowBottom - 1 && box!.y + box!.height <= 500;
  };
  await slot(page, '2099-03-05 10:00').focus();
  await page.keyboard.press('ArrowUp');
  await expect(slot(page, at)).toBeFocused();
  await expect
    .poll(async () => {
      const t = (await tops(page, 'miércoles'))!;
      return Math.abs(t.bandTop - t.rowBottom);
    })
    .toBeLessThanOrEqual(1);
  expect(await labelIsInView()).toBe(true);
  /** The band goes behind the heads, and Tab brings its label back. */
  const { rowBottom } = (await tops(page, 'miércoles'))!;
  const height = await slot(page, at).evaluate(
    (el) => el.getBoundingClientRect().height,
  );
  const by =
    (await slot(page, at).evaluate((el) => el.getBoundingClientRect().top)) -
    rowBottom +
    height -
    2;
  await page.locator('main').evaluate((main, by) => (main.scrollTop += by), by);
  expect(await labelTop()).toBeLessThan(rowBottom);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(slot(page, at)).toBeFocused();
  await expect.poll(labelIsInView).toBe(true);
});

test('with no teacher price there are no slots, and the empty text does not offer one', async ({
  page,
}) => {
  await answer(page, 'rates.hourRates', []);
  await page.goto(emptyWeek);
  await expect(page.locator('[data-reason]')).toBeVisible();
  await expect(page.getByRole('region', { name: /de abril, / })).toHaveCount(7);
  await expect(page.locator('[data-at]')).toHaveCount(0);
  const text = page.getByText('No hay clases del 6 al 12 de abril.');
  await expect(text).toBeVisible();
  await expect(text).not.toContainText('Elegí un hueco');
});

test('the label of a slot is in view when its band is higher than the room under the heads', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await showRows(page, [
    ...weekRows(),
    ...Array.from({ length: 8 }, () =>
      makeRow(instant('2099-03-06', '10:00'), '1.00', [noDebt]),
    ),
  ]);
  await page.goto('/clases?vista=horario');
  await expectOpenAt(page);
  const at = '2099-03-06 10:00';
  await slot(page, '2099-03-05 10:00').focus();
  await page.keyboard.press('ArrowDown');
  await expect(slot(page, at)).toBeFocused();
  const { rowBottom } = (await tops(page, 'viernes'))!;
  const room = 500 - rowBottom;
  expect(
    await slot(page, at).evaluate((el) => el.getBoundingClientRect().height),
  ).toBeGreaterThan(room);
  await expect
    .poll(async () => {
      const box = await slot(page, at).locator('span').boundingBox();
      return box!.y >= rowBottom - 1 && box!.y + box!.height <= 501;
    })
    .toBe(true);
});

test('a window that gets narrow keeps one tab stop, on the hour of the slot', async ({
  page,
}) => {
  await showRows(page, thursday());
  await page.goto('/clases?vista=horario');
  await slot(page, '2099-03-05 08:30').focus();
  await expect(slot(page, '2099-03-05 08:30')).toHaveAttribute('tabindex', '0');
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(page.locator('[data-at][tabindex="0"]')).toHaveCount(1);
  await expect(slot(page, '2099-03-05 08:00')).toHaveAttribute('tabindex', '0');
});

test('a slot is an hour at 1280 px when the axis has more than 18 hours', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await showRows(page, [
    makeRow(instant('2099-03-05', '00:30'), '1.00', [noDebt]),
  ]);
  await page.goto('/clases?vista=horario');
  await expect(page.locator('[data-at]')).toHaveCount(7 * 22);
});

const strip = (page: Page) => page.getByRole('group', { name: 'Día' });
const dayRegion = (page: Page) =>
  page.getByRole('region', { name: /\d de (marzo|abril), / });
const filtersButton = (page: Page) =>
  page.getByRole('button', { name: /^Filtros/ });

test('a phone shows the strip of the week and the classes of one day', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await showRows(page, weekRows());
  await page.goto('/clases');
  await expect(strip(page).getByRole('button')).toHaveCount(7);
  await expect(
    strip(page).getByRole('button', {
      name: 'jueves 5 de marzo, hoy, 3 clases',
    }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(dayRegion(page)).toHaveCount(1);
  const links = dayRegion(page).getByRole('link');
  await expect(links).toHaveCount(3);
  await expect(links.first()).toContainText(
    times(instant('2099-03-05', '08:00'), '1.00'),
  );
  /** The classes do not share an hour, but each has the full width, so each has its own line. */
  const boxes = await links.evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect().toJSON()),
  );
  for (const [i, box] of boxes.slice(1).entries())
    expect(box.y).toBeGreaterThanOrEqual(boxes[i]!.y + boxes[i]!.height);
  const rule = (await links
    .last()
    .locator('[data-slot=class-rule]')
    .boundingBox())!;
  expect(rule.x).toBeGreaterThan(375 / 2);
});

test('a press on a day shows it, "hoy" leaves no day and "Back" brings it back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await showRows(page, weekRows());
  await page.goto('/clases');
  const links = dayRegion(page).getByRole('link');
  await expect(links).toHaveCount(3);
  const monday = strip(page).getByRole('button', {
    name: 'lunes 2 de marzo, 1 clase',
  });
  await monday.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/dia=2099-03-02/);
  await expect(links).toHaveCount(1);
  await expect(monday).toHaveAttribute('aria-pressed', 'true');
  await expect(monday).toBeFocused();
  await strip(page)
    .getByRole('button', { name: /, hoy, / })
    .click();
  await expect.poll(() => dayOf(page)).toBeNull();
  await expect(links).toHaveCount(3);
  await page.goBack();
  await expect(page).toHaveURL(/dia=2099-03-02/);
  await expect(links).toHaveCount(1);
});

test('the strip keeps the focus when "Back" changes the week', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/clases?dia=2099-03-04');
  await page.getByRole('button', { name: 'Semana siguiente' }).click();
  const tuesday = strip(page).getByRole('button', { name: /^martes 10/ });
  await tuesday.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/dia=2099-03-10/);
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/dia=2099-03-04/);
  await expect(
    strip(page).getByRole('button', { name: /^martes 3/ }),
  ).toBeFocused();
});

test('a new week moves the strip at once and shows a skeleton until its classes come', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await showRows(page, weekRows());
  await page.goto('/clases');
  await expect(dayRegion(page).getByRole('link')).toHaveCount(3);
  let open = () => {};
  const held = new Promise<void>((resolve) => (open = resolve));
  await page.route(/classSessions\.range/, async (route) => {
    await held;
    await route.fallback();
  });
  await page.getByRole('button', { name: 'Semana siguiente' }).click();
  await expect(
    strip(page).getByRole('button', { name: 'lunes 9 de marzo', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    schedule(page).getByRole('status').filter({ hasText: 'Cargando' }),
  ).toBeVisible();
  await expect(dayRegion(page)).toHaveCount(0);
  open();
  await expect(
    strip(page).getByRole('button', { name: 'lunes 9 de marzo, 0 clases' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('No hay clases este día.')).toBeVisible();
});

test('an hour button of a phone opens the form at that hour, and the save keeps the focus on it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const teachers = await read(page, 'teachers.list');
  const teacher = teachers.find((t: { isActive: boolean }) => t.isActive);
  await page.goto(emptyWeek);
  const button = page.getByRole('button', {
    name: 'Agregar clase el miércoles 8 de abril a las 10:00',
  });
  await button.click();
  const sheet = page.getByRole('dialog', { name: 'Agregar clase' });
  await expect(sheet.getByRole('textbox', { name: 'Fecha' })).toHaveValue(
    '08/04/2099',
  );
  await expect(
    sheet.getByRole('textbox', { name: 'Hora de inicio' }),
  ).toHaveValue('10:00');
  await sheet
    .getByRole('combobox', { name: 'Profesor', exact: true })
    .fill(teacher.lastName);
  await sheet.getByRole('option', { name: fullName(teacher) }).click();
  await sheet
    .getByRole('combobox', { name: 'Precio del profesor por hora' })
    .selectOption({ index: 1 });
  await sheet.getByRole('textbox', { name: 'Duración (h)' }).fill('1');
  await sheet.getByRole('button', { name: 'Guardar clase' }).click();
  try {
    await expect(sheet).toBeHidden();
    await expect(dayRegion(page).getByRole('link')).toHaveCount(1);
    await expect(button).toBeFocused();
  } finally {
    const made = await read(
      page,
      'classSessions.range',
      { from: instant('2099-04-08'), to: instant('2099-04-09') },
      ['from', 'to'],
    );
    for (const { id } of made) await post(page, 'classSessions.delete', { id });
  }
});

test('with no teacher price a phone has no hour buttons', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await answer(page, 'rates.hourRates', []);
  await page.goto(emptyWeek);
  await expect(page.locator('[data-reason]')).toBeVisible();
  await expect(page.getByText('No hay clases este día.')).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Agregar clase a las' }),
  ).toHaveCount(0);
});

test('the filters of a phone are behind their button, which counts them', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await showRows(page, weekRows());
  await page.goto('/clases');
  const toggle = filtersButton(page);
  const fields = [
    page.getByLabel('Profesor', { exact: true }),
    studentField(page),
    payField(page),
  ];
  await expect(toggle).toHaveAccessibleName('Filtros');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  for (const field of fields) await expect(field).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  for (const field of fields) await expect(field).toBeVisible();
  await showRows(page, []);
  await payField(page).selectOption('pagada');
  await expect(toggle).toHaveAccessibleName('Filtros, 1 en uso');
  await expect(
    page.getByText('Ninguna clase de este día coincide con los filtros.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(page).not.toHaveURL(/pago=/);
  await expect(toggle).toHaveAccessibleName('Filtros');
  await expect(page.getByText('No hay clases este día.')).toBeVisible();

  await page.goto('/clases?vista=lista');
  await expect(toggle).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(toggle).toBeHidden();
  for (const field of fields) await expect(field).toBeVisible();
});

test('the strip and the hours stick, and a new day starts under them', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 500 });
  const many = (day: string) =>
    Array.from({ length: 10 }, () =>
      makeRow(instant(day, '10:00'), '1.00', [noDebt]),
    );
  await showRows(page, [...many('2099-03-05'), ...many('2099-03-06')]);
  await page.goto('/clases');
  const links = dayRegion(page).getByRole('link');
  await expect(links).toHaveCount(10);
  const edges = () =>
    page.evaluate(() => {
      const box = (el: Element | null) => el!.getBoundingClientRect();
      return {
        main: box(document.querySelector('main')).top,
        strip: box(document.querySelector('[role=group][aria-label=Día]')),
        row: box(
          document.querySelector(
            'section[aria-label=Horario] div[aria-hidden].sticky',
          ),
        ),
      };
    });
  const linkTop = () =>
    links.first().evaluate((el) => el.getBoundingClientRect().top);
  const first = await edges();
  const headsBottom = first.main + first.strip.height + first.row.height;
  /** The first link goes far above the heads. */
  const by = (await linkTop()) - headsBottom + 150;
  await page.locator('main').evaluate((main, by) => (main.scrollTop += by), by);
  const stuck = await edges();
  expect(Math.abs(stuck.strip.top - stuck.main)).toBeLessThanOrEqual(1);
  expect(Math.abs(stuck.row.top - stuck.strip.bottom)).toBeLessThanOrEqual(1);
  expect(await linkTop()).toBeLessThan(stuck.row.bottom);
  await strip(page)
    .getByRole('button', { name: /^viernes 6/ })
    .click();
  await expect(dayRegion(page)).toHaveAccessibleName(/^viernes 6/);
  await expect
    .poll(async () => (await linkTop()) - stuck.row.bottom)
    .toBeGreaterThanOrEqual(-1);
  expect((await linkTop()) - stuck.row.bottom).toBeLessThan(20);
});

test('a failed load keeps the strip, and the retry brings the classes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await showRows(page, thursday());
  const abort = (route: Route) => route.abort();
  await page.route(/classSessions\.range/, abort);
  await page.goto('/clases');
  await expect(schedule(page).getByRole('alert')).toBeVisible({
    timeout: 15_000,
  });
  await expect(strip(page).getByRole('button')).toHaveCount(7);
  await page.unroute(/classSessions\.range/, abort);
  await schedule(page).getByRole('button', { name: 'Reintentar' }).click();
  await expect(dayRegion(page).getByRole('link')).toHaveCount(3);
  await expect(schedule(page)).toBeFocused();
});

test('a phone that turns wide opens the schedule at the day', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 500 });
  await showRows(page, weekRows());
  await page.goto('/clases');
  await expect(dayRegion(page).getByRole('link')).toHaveCount(3);
  await page.setViewportSize({ width: 1440, height: 500 });
  await expectOpenAt(page);
});

for (const colorScheme of themes)
  test(`the schedule of a phone passes axe and fits 375 and 320 px, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const long = (lastName: string) => ({
      ...noDebt,
      name: 'María Candelaria Josefina',
      lastName,
    });
    await showRows(page, [
      ...thursday(),
      makeRow(instant('2099-03-05', '10:00'), '4.00', [
        long('Fernández de Kirchner Ibarguren'),
        long('Rodríguez Larreta Zubizarreta'),
      ]),
    ]);
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/clases');
      await expect(dayRegion(page).getByRole('link')).toHaveCount(4);
      await expect(
        page
          .getByRole('group', { name: 'Agregar clase a las' })
          .getByRole('button'),
      ).toHaveCount(7);
      const small = await page
        .locator(
          '[aria-label=Día] button, [role=group][aria-labelledby] button',
        )
        .evaluateAll((buttons) =>
          buttons
            .map((button) => button.getBoundingClientRect())
            .filter((box) => box.width < 44 || box.height < 44),
        );
      expect(small).toEqual([]);
      await expectAccessible(page);
      await expectNoSidewaysScroll(page);
      await filtersButton(page).click();
      await expect(payField(page)).toBeVisible();
      await expectAccessible(page);
      await expectNoSidewaysScroll(page);
    }
    await showRows(page, []);
    await page.goto('/clases');
    await expect(page.getByText('No hay clases este día.')).toBeVisible();
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
  });
