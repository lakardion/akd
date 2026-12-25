import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  day,
  fullName,
  hours,
  instant,
  isoDay,
  money,
  times,
} from '../../src/format.ts';
import { answer, read } from './api.ts';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  failOnPageFailures,
  themes,
} from './checks.ts';

/** A computer outside Argentina must still see the hour of Argentina. */
test.use({ timezoneId: 'Asia/Tokyo' });
failOnPageFailures();

const rows = (page: Page) => page.locator('tbody tr');
const listOf = (page: Page) =>
  page.getByRole('region', { name: 'Lista de clases' });
const listCall = /classSessions\.list/;
const failedText = 'Algo salió mal. Probá de nuevo.';

type Student = { debtHours: string; debtAmount: string };

const makeRow = (
  date: Date,
  hoursValue: string,
  students: Student[],
  locked = false,
  teacher = { name: 'Clara', lastName: 'Benavídez' },
) => ({
  id: crypto.randomUUID(),
  date: date.toISOString(),
  hours: hoursValue,
  teacherId: crypto.randomUUID(),
  teacherName: teacher.name,
  teacherLastName: teacher.lastName,
  locked,
  students: students.map((s, i) => ({
    id: crypto.randomUUID(),
    name: 'Karen',
    lastName: `Olmedo${i}`,
    ...s,
  })),
});

const noDebt = { debtHours: '0.00', debtAmount: '0.00' };
const debt = { debtHours: '2.00', debtAmount: '475000.00' };

/** Two classes on one day, one with a debt and one with no students, then a paid one and one not paid. */
const fourRows = [
  /** 20:00 in Argentina is already the next day in Tokyo. */
  makeRow(instant('2099-03-05', '20:00'), '2.00', [debt], false, {
    name: 'Francisco Javier',
    lastName: 'González Arrieta de Mendizábal',
  }),
  makeRow(instant('2099-03-05', '08:00'), '1.50', []),
  makeRow(instant('2020-05-04', '10:00'), '1.00', [noDebt], true),
  makeRow(instant('2020-05-03', '10:00'), '1.00', [noDebt]),
];

const showFourRows = async (page: Page) => {
  await answer(
    page,
    'classSessions.list',
    { classSessions: fourRows, nextCursor: null },
    fourRows.map((_, i) => `classSessions.${i}.date`),
  );
  await page.goto('/clases');
  await expect(rows(page)).toHaveCount(4);
};

test('"Cargar más" keeps the order and the focus, and the head stays in view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const pages = [
    await read(page, 'classSessions.list', {}),
    await read(page, 'classSessions.list', { cursor: 2 }),
    await read(page, 'classSessions.list', { cursor: 3 }),
  ];
  expect(pages[2].classSessions.length).toBeGreaterThan(0);
  await page.goto('/clases');
  const more = page.getByRole('button', { name: 'Cargar más' });
  await expect(rows(page)).toHaveCount(pages[0].classSessions.length);
  await more.focus();
  for (const count of [2, 3]) {
    await page.keyboard.press('Enter');
    await expect(rows(page)).toHaveCount(
      pages.slice(0, count).reduce((sum, p) => sum + p.classSessions.length, 0),
    );
    await expect(more).toBeFocused();
  }
  const expected = pages.flatMap((p) => p.classSessions) as {
    date: string;
    hours: string;
    teacherName: string;
    teacherLastName: string;
  }[];
  const shown = await rows(page).evaluateAll((trs) =>
    trs.map((tr) => {
      const cells = tr.querySelectorAll('td');
      return [
        tr.querySelector('th')!.textContent!.split(', clase de')[0],
        cells[1]!.textContent,
        cells[3]!.textContent,
      ];
    }),
  );
  expect(shown).toEqual(
    expected.map((row) => [
      times(new Date(row.date), row.hours),
      fullName({ name: row.teacherName, lastName: row.teacherLastName }),
      hours(row.hours),
    ]),
  );
  await rows(page).last().scrollIntoViewIfNeeded();
  const head = page.locator('thead');
  await expect(head).toBeInViewport();
  /** A row that starts a day goes under the head, and the head must stay on top at both ends. */
  const covered = await page.evaluate(() => {
    const thead = document.querySelector('thead')!;
    const main = document.querySelector('main')!;
    const start = [...document.querySelectorAll('tbody tr')].filter(
      (tr, i) =>
        i > 2 && !tr.querySelector('td')!.querySelector('span.sr-only'),
    )[0]!;
    main.scrollTop +=
      start.getBoundingClientRect().top -
      thead.getBoundingClientRect().bottom +
      10;
    const box = thead.getBoundingClientRect();
    const y = box.y + box.height / 2;
    return [box.x + 20, box.x + box.width / 2].map(
      (x) => document.elementFromPoint(x, y)?.closest('thead') !== null,
    );
  });
  expect(covered).toEqual([true, true]);
});

test('a link focused by keyboard stays below the head', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 400 });
  await page.goto('/clases');
  await page.getByRole('button', { name: 'Cargar más' }).click();
  await expect(rows(page)).toHaveCount(30);
  const link = rows(page).nth(10).getByRole('link');
  await expect(link).toBeVisible();
  /** Chromium centers a control that is out of view, so the link goes behind the head first. */
  await page.evaluate(() => {
    const thead = document.querySelector('thead')!;
    const a = document.querySelectorAll('tbody tr a')[10]!;
    document.querySelector('main')!.scrollTop +=
      a.getBoundingClientRect().top - thead.getBoundingClientRect().top - 5;
  });
  await link.focus();
  const [linkTop, headBottom] = await page.evaluate(() => [
    document.activeElement!.getBoundingClientRect().top,
    document.querySelector('thead')!.getBoundingClientRect().bottom,
  ]);
  expect(linkTop).toBeGreaterThanOrEqual(headBottom);
});

test('the day shows once, and each kind of row says what it is', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await showFourRows(page);
  const [first, second, paid, unpaid] = [0, 1, 2, 3].map((i) =>
    rows(page).nth(i),
  ) as [Locator, Locator, Locator, Locator];
  const dayText = (i: number) =>
    rows(page).nth(i).getByRole('cell').first().locator('span');
  await expect(dayText(0)).not.toHaveClass(/sr-only/);
  await expect(dayText(1)).toHaveClass(/sr-only/);
  await expect(dayText(2)).not.toHaveClass(/sr-only/);
  await expect(dayText(3)).not.toHaveClass(/sr-only/);
  for (const i of [0, 1, 2, 3])
    await expect(dayText(i)).toHaveText(day(new Date(fourRows[i]!.date)));
  await expect(first.getByRole('cell').first()).toHaveCSS(
    'grid-column-start',
    '1',
  );

  await expect(first.getByRole('rowheader')).toContainText(
    times(instant('2099-03-05', '20:00'), 2),
  );
  await expect(first.getByRole('cell').nth(2)).toHaveText(
    'Olmedo0 Karen (debe 2 h)',
  );
  await expect(first.getByRole('cell').nth(3)).toHaveText(hours('2'));
  await expect(first.getByRole('cell').nth(4)).toHaveText(
    `Debe ${money(475000)}`,
  );
  await expect(first.getByText('Por dar, sin pagar')).toBeVisible();

  await expect(second.getByRole('cell').nth(2)).toHaveText('Sin alumnos');
  await expect(second.getByRole('cell').last()).toHaveText('Por dar');

  await expect(paid.getByText('Dada, pagada')).toBeVisible();
  await expect(paid.getByRole('cell').nth(4)).toHaveText('');
  await expect(unpaid.getByText('Dada, sin pagar')).toBeVisible();
});

test('with no class it says so', async ({ page }) => {
  await answer(page, 'classSessions.list', {
    classSessions: [],
    nextCursor: null,
  });
  await page.goto('/clases');
  await expect(page.getByText('Todavía no hay clases.')).toBeVisible();
});

for (const width of [1440, 375])
  test(`a press in the corner of a row opens its detail at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/clases');
    const row = rows(page).first();
    await expect(row).toBeVisible();
    const box = (await row.boundingBox())!;
    await page.mouse.click(box.x + box.width - 4, box.y + box.height - 4);
    await expect(
      page.getByRole('dialog', { name: 'Clase', exact: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(/clase=/);
  });

for (const colorScheme of themes)
  test(`the list passes axe and fits 1440, 1280, 1024 and 320 px, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    for (const width of [1440, 1280, 1024, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await showFourRows(page);
      await expectAccessible(page);
      await expectNoSidewaysScroll(page);
      if (width === 1280) {
        /** The debt of 475.000 must not leave its cell. */
        const mark = rows(page).first().getByRole('cell').nth(4);
        const [markRight, cellRight] = await mark.evaluate((cell) => [
          cell.firstElementChild!.getBoundingClientRect().right,
          cell.getBoundingClientRect().right,
        ]);
        expect(markRight).toBeLessThanOrEqual(cellRight);
      }
    }
  });

const nearRows = () => [
  makeRow(instant(isoDay(), '10:00'), '1.00', [noDebt]),
  makeRow(instant(isoDay(), '09:00'), '1.00', [noDebt]),
  makeRow(instant('2020-05-03', '10:00'), '1.00', [noDebt]),
];

const showNearRows = async (page: Page) => {
  const data = nearRows();
  await answer(
    page,
    'classSessions.list',
    { classSessions: data, nextCursor: null },
    data.map((_, i) => `classSessions.${i}.date`),
  );
  await page.goto('/clases');
  await expect(rows(page)).toHaveCount(3);
};

test('a day close to today says so under the day, once', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await showNearRows(page);
  const dayCell = (i: number) => rows(page).nth(i).getByRole('cell').first();
  await expect(dayCell(0)).toHaveText(/Hoy$/);
  await expect(dayCell(1)).not.toContainText('Hoy');
  await expect(dayCell(2)).not.toContainText('Hoy');
});

for (const colorScheme of themes)
  test(`a near day passes axe and fits 1440 and 320 px, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await showNearRows(page);
      await expectAccessible(page);
      await expectNoSidewaysScroll(page);
    }
  });

test('the last page ends the list and keeps the focus in it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const paths = (n: number) =>
    Array.from({ length: n }, (_, i) => `classSessions.${i}.date`);
  await answer(
    page,
    'classSessions.list',
    { classSessions: fourRows, nextCursor: 2 },
    paths(4),
  );
  await page.goto('/clases');
  await expect(rows(page)).toHaveCount(4);
  const last = makeRow(instant('2019-01-02', '10:00'), '1.00', [noDebt]);
  await answer(
    page,
    'classSessions.list',
    { classSessions: [last], nextCursor: null },
    paths(1),
  );
  const more = listOf(page).getByRole('button', { name: 'Cargar más' });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveCount(5);
  await expect(listOf(page).getByText('No hay más clases.')).toBeVisible();
  await expect(more).toHaveCount(0);
  await expect(listOf(page)).toBeFocused();
  await expect(listOf(page).getByRole('status')).toHaveText(
    '5 clases en la lista',
  );
});

test('the focus stays where the user put it when the list ends', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await answer(
    page,
    'classSessions.list',
    { classSessions: [fourRows[0]!], nextCursor: 2 },
    ['classSessions.0.date'],
  );
  await page.goto('/clases');
  await expect(rows(page)).toHaveCount(1);
  await answer(
    page,
    'classSessions.list',
    { classSessions: [fourRows[3]!], nextCursor: null },
    ['classSessions.0.date'],
  );
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(listCall, async (route) => {
    if (route.request().url().includes('cursor')) await held;
    await route.fallback();
  });
  await listOf(page).getByRole('button', { name: 'Cargar más' }).focus();
  await page.keyboard.press('Enter');
  const link = rows(page).first().getByRole('link');
  await link.focus();
  release();
  await expect(listOf(page).getByText('No hay más clases.')).toBeVisible();
  /** The page moves the focus in a timer, so let it run first. */
  await page.waitForTimeout(100);
  await expect(link).toBeFocused();
});

test('a failed load can be tried again, and a failed refresh keeps the rows', async ({
  page,
}) => {
  const region = listOf(page);
  let isDown = true;
  await page.route(listCall, (route) =>
    isDown ? route.abort() : route.continue(),
  );
  await page.goto('/clases');
  await expect(region.getByRole('alert')).toHaveText(failedText);
  isDown = false;
  await region.getByRole('button', { name: 'Reintentar' }).click();
  await expect(rows(page).first()).toBeVisible();
  await expect(region.getByRole('alert')).toHaveCount(0);
  await expect(region).toBeFocused();

  const count = await rows(page).count();
  isDown = true;
  await page.evaluate(() =>
    window.dispatchEvent(new Event('visibilitychange')),
  );
  await expect(region.getByRole('alert')).toHaveText(failedText);
  await expect(
    region.getByRole('button', { name: 'Reintentar' }),
  ).toBeVisible();
  await expect(rows(page)).toHaveCount(count);
});

for (const colorScheme of themes)
  test(`a failed later page shows next to "Cargar más" and can be tried again, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 320, height: 900 });
    const region = listOf(page);
    await page.goto('/clases');
    await expect(rows(page)).toHaveCount(15);
    const more = region.getByRole('button', { name: 'Cargar más' });
    let isDown = true;
    await page.route(listCall, (route) =>
      isDown && route.request().url().includes('cursor')
        ? route.abort()
        : route.continue(),
    );
    await more.focus();
    await page.keyboard.press('Enter');
    await expect(region.getByRole('alert')).toHaveText(failedText);
    await expect(
      region.getByRole('button', { name: 'Reintentar' }),
    ).toHaveCount(0);
    await expect(rows(page)).toHaveCount(15);
    await expect(more).toBeFocused();
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
    isDown = false;
    await page.keyboard.press('Enter');
    await expect(rows(page)).toHaveCount(30);
    await expect(region.getByRole('alert')).toHaveCount(0);
  });
