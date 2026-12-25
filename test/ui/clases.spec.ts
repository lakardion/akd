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
import {
  answer,
  makeClass,
  makeStudent,
  debt,
  makeRow,
  makeTeacher,
  noDebt,
  post,
  read,
  type Person,
} from './api.ts';
import {
  expectAccessible,
  expectNoSidewaysScroll,
  failOnPageFailures,
  themes,
} from './checks.ts';

/** A computer outside Argentina must still see the hour of Argentina. */
test.use({ timezoneId: 'Asia/Tokyo' });
let isRefusing = false;
test.beforeEach(() => {
  isRefusing = false;
});
failOnPageFailures(
  (response) => isRefusing && /students\.single/.test(response.url()),
);

const rows = (page: Page) => page.locator('tbody tr');
const listOf = (page: Page) =>
  page.getByRole('region', { name: 'Lista de clases' });
const listCall = /classSessions\.list/;
const failedText = 'Algo salió mal. Probá de nuevo.';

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
  await page.goto('/clases?vista=lista');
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
  await page.goto('/clases?vista=lista');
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
  await page.goto('/clases?vista=lista');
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
  await expect(second.getByRole('cell').nth(5)).toHaveText('Por dar');

  await expect(paid.getByText('Dada, pagada')).toBeVisible();
  await expect(paid.getByRole('cell').nth(4)).toHaveText('');
  await expect(unpaid.getByText('Dada, sin pagar')).toBeVisible();
});

test('with no class it says so', async ({ page }) => {
  await answer(page, 'classSessions.list', {
    classSessions: [],
    nextCursor: null,
  });
  await page.goto('/clases?vista=lista');
  await expect(page.getByText('Todavía no hay clases.')).toBeVisible();
});

for (const width of [1440, 375])
  test(`a press in the corner of a row opens its detail at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/clases?vista=lista');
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
  await page.goto('/clases?vista=lista');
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
  await page.goto('/clases?vista=lista');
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
  await page.goto('/clases?vista=lista');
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
  await page.goto('/clases?vista=lista');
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
    await page.goto('/clases?vista=lista');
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

const reason = 'Está pagada al profesor. Primero deshacé el pago.';
const rowOf = (page: Page, teacher: Person) =>
  rows(page).filter({ hasText: teacher.label });
const menuOf = (row: Locator) =>
  row.getByRole('button', { name: /^Acciones de la clase de/ });
const toasts = (page: Page) => page.getByRole('region', { name: 'Avisos' });
const june = instant('2099-06-10', '21:30');

/** Opens the menu of a row by keyboard and chooses the item at `index`. */
async function choose(page: Page, row: Locator, index: number) {
  await menuOf(row).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu')).toBeVisible();
  for (let i = 0; i < index; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
}

/** Presses "Guardar clase" with the keyboard. */
async function saveByKeyboard(page: Page) {
  const save = page.getByRole('button', { name: 'Guardar clase' });
  await save.focus();
  await page.keyboard.press('Enter');
}

const remove = (page: Page, id: string) =>
  post(page, 'classSessions.delete', { id });

test('"Editar" works by keyboard, keeps the focus on the menu, and the menu opens again', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const teacher = await makeTeacher(page);
  const { id } = await makeClass(page, teacher, undefined, june);
  await page.goto('/clases?vista=lista');
  const row = rowOf(page, teacher);
  await expect(row).toBeVisible();
  await choose(page, row, 0);
  const dialog = page.getByRole('dialog', { name: 'Editar clase' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Duración (h)' }).fill('1');
  await saveByKeyboard(page);
  await expect(dialog).toBeHidden();
  await expect(row.getByRole('link')).toContainText(times(june, '1'));
  expect((await read(page, 'classSessions.detail', { id })).hours).toBe('1.00');
  await expect(
    toasts(page).getByText(
      `Guardaste la clase de ${teacher.label}, ${day(june)}, ${times(june, '1')}.`,
    ),
  ).toBeVisible();
  await expect(
    toasts(page).getByRole('link', { name: 'Ver clase' }),
  ).toHaveCount(0);
  /** The page moves the focus in a timer, so let it run first. */
  await page.waitForTimeout(100);
  await expect(menuOf(row)).toBeFocused();
  await choose(page, row, 0);
  await expect(
    page.getByRole('dialog', { name: 'Editar clase' }),
  ).toBeVisible();
  await remove(page, id);
});

test('"Duplicar" works by keyboard, and "Ver clase" opens the copy', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const teacher = await makeTeacher(page);
  const { id } = await makeClass(page, teacher, undefined, june);
  await page.goto(`/clases?vista=lista&profesor=${teacher.id}`);
  const row = rowOf(page, teacher);
  await expect(row).toBeVisible();
  await choose(page, row, 1);
  const dialog = page.getByRole('dialog', { name: 'Duplicar clase' });
  const copy = new Date(june.getTime() + 7 * 86_400_000);
  await expect(dialog.getByLabel('Fecha')).toHaveValue('17/06/2099');
  await saveByKeyboard(page);
  await expect(dialog).toBeHidden();
  await expect(
    toasts(page).getByText(
      `Agregaste la clase de ${teacher.label}, ${day(copy)}, ${times(copy, '2')}.`,
    ),
  ).toBeVisible();
  await page.waitForTimeout(100);
  /** The copy is a newer class, so the source row is not the first one. */
  await expect(
    page.getByRole('button', {
      name: `Acciones de la clase de ${teacher.label}, ${day(june)}, ${times(june, '2')}`,
    }),
  ).toBeFocused();
  await toasts(page).getByRole('link', { name: 'Ver clase' }).focus();
  await page.keyboard.press('Enter');
  const detail = page.getByRole('dialog', { name: 'Clase', exact: true });
  await expect(detail).toContainText(day(copy));
  const classes = await read(page, 'classSessions.list', {
    teacherId: teacher.id,
  });
  const created = classes.classSessions.find(
    (c: { id: string }) => c.id !== id,
  );
  /** The copy can be out of the filter, so the link drops it. */
  await expect(page).toHaveURL(
    new RegExp(`/clases\\?clase=${created.id}&dia=2099-06-17$`),
  );
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page
      .getByRole('region', { name: /^miércoles 17 de junio/ })
      .getByRole('link', { name: new RegExp(teacher.lastName) }),
  ).toBeVisible();
  await remove(page, id);
  await remove(page, created.id);
});

test('"Eliminar" works by keyboard, keeps the focus in the list, and a second one opens', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const first = await makeTeacher(page);
  const second = await makeTeacher(page);
  await makeClass(page, first, undefined, june);
  const other = await makeClass(page, second, undefined, june);
  await page.goto('/clases?vista=lista');
  await expect(rowOf(page, first)).toBeVisible();
  await choose(page, rowOf(page, first), 2);
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText(
    `¿Eliminar la clase de ${first.label}, ${day(june)}, ${times(june, '2')}?`,
  );
  await dialog.getByRole('button', { name: 'Eliminar clase' }).focus();
  await page.keyboard.press('Enter');
  await expect(rowOf(page, first)).toHaveCount(0);
  await expect(dialog).toBeHidden();
  expect(
    (await read(page, 'classSessions.list', { teacherId: first.id }))
      .classSessions,
  ).toEqual([]);
  await page.waitForTimeout(100);
  expect(
    await page.evaluate(() =>
      document
        .querySelector('[aria-label="Lista de clases"]')!
        .contains(document.activeElement),
    ),
  ).toBe(true);
  await choose(page, rowOf(page, second), 2);
  await expect(page.getByRole('alertdialog')).toContainText(second.label);
  await remove(page, other.id);
});

test('a paid class cannot be edited or deleted from the menu, and says why', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await showFourRows(page);
  const item = (name: string) => page.getByRole('menuitem', { name });
  await menuOf(rows(page).nth(2)).click();
  for (const name of ['Editar', 'Eliminar']) {
    await expect(item(name)).toHaveAttribute('aria-disabled', 'true');
    await expect(item(name)).toContainText(reason);
  }
  await expect(item('Duplicar')).not.toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await menuOf(rows(page).first()).click();
  for (const name of ['Editar', 'Duplicar', 'Eliminar'])
    await expect(item(name)).not.toHaveAttribute('aria-disabled', 'true');
});

test('a failed read of "Editar" shows a notice that stays, and no form', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const teacher = await makeTeacher(page);
  const { id } = await makeClass(page, teacher, undefined, june);
  await page.goto('/clases?vista=lista');
  await expect(rowOf(page, teacher)).toBeVisible();
  await page.route(/classSessions\.detail/, (route) => route.abort());
  await menuOf(rowOf(page, teacher)).click();
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  await expect(toasts(page).getByText(failedText)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  /** The default of a toast is 5 s. */
  await page.waitForTimeout(6000);
  await expect(toasts(page).getByText(failedText)).toBeVisible();
  await page.unroute(/classSessions\.detail/);
  await remove(page, id);
});

for (const colorScheme of themes)
  test(`the open menu of a paid class passes axe and fits 1440 and 320 px, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await showFourRows(page);
      await menuOf(rows(page).nth(2)).click();
      await expect(page.getByRole('menu')).toBeVisible();
      await expectAccessible(page, '[role=menu]');
      await expectNoSidewaysScroll(page);
    }
  });

test('the latest press wins when a slow read of "Editar" answers late', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const [a, b] = [await makeTeacher(page), await makeTeacher(page)] as [
    Person,
    Person,
  ];
  const first = await makeClass(page, a, undefined, june);
  const second = await makeClass(page, b, undefined, june);
  await page.goto('/clases?vista=lista');
  await expect(rowOf(page, a)).toBeVisible();
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/classSessions\.detail/, async (route) => {
    await held;
    await route.fallback();
  });
  const answered = page.waitForResponse(/classSessions\.detail/);
  await menuOf(rowOf(page, a)).click();
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  await menuOf(rowOf(page, b)).click();
  await page.getByRole('menuitem', { name: 'Eliminar' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Cancelar' })
    .click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  release();
  await answered;
  await page.waitForTimeout(200);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await remove(page, first.id);
  await remove(page, second.id);
});

type Row = {
  id: string;
  teacherId: string;
  teacherName: string;
  teacherLastName: string;
  students: { id: string; name: string; lastName: string }[];
};
type Input = { teacherId?: string; studentId?: string; paid?: boolean };

const teacherField = (page: Page) =>
  page.getByRole('combobox', { name: 'Profesor', exact: true });
const studentField = (page: Page) =>
  page.getByRole('combobox', { name: 'Alumno', exact: true });
const payField = (page: Page) =>
  page.getByRole('combobox', { name: 'Pago al profesor', exact: true });
const searchOf = (page: Page) => new URL(page.url()).search;
const historyLength = (page: Page) => page.evaluate(() => history.length);

const shownIds = (page: Page) =>
  rows(page).evaluateAll((trs) =>
    trs.map((tr) =>
      new URL(tr.querySelector('a')!.href).searchParams.get('clase'),
    ),
  );
const idsOf = async (page: Page, input: object = {}) =>
  ((await read(page, 'classSessions.list', input)).classSessions as Row[]).map(
    (row) => row.id,
  );
const expectShown = async (page: Page, input?: Input) =>
  expect.poll(() => shownIds(page)).toEqual(await idsOf(page, input));

/** An unpaid class that has a student. */
const unpaidWithStudent = async (page: Page) => {
  const { classSessions } = await read(page, 'classSessions.list', {
    paid: false,
  });
  /** The demo data has two people with one name. */
  const names = ((await read(page, 'students.list')) as Row['students']).map(
    fullName,
  );
  const unique = (student: Row['students'][number]) =>
    names.filter((name) => name === fullName(student)).length === 1;
  for (const row of classSessions as Row[]) {
    const student = row.students.find(unique);
    if (student) return { teacherId: row.teacherId, student };
  }
  throw new Error('No unpaid class has a student with a unique name.');
};

/** Holds the next calls of the list until `release` runs. */
const holdList = async (page: Page) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(listCall, async (route) => {
    await held;
    await route.fallback();
  });
  return release;
};

test('each filter narrows the list as the API does', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { teacherId, student } = await unpaidWithStudent(page);
  await page.goto('/clases?vista=lista');
  await expect(rows(page).first()).toBeVisible();
  await teacherField(page).selectOption(teacherId);
  await expect(page).toHaveURL(new RegExp(`profesor=${teacherId}`));
  await expectShown(page, { teacherId });
  await payField(page).selectOption('impaga');
  await expect(page).toHaveURL(/pago=impaga/);
  await expectShown(page, { teacherId, paid: false });
  await studentField(page).fill(student.lastName);
  await page.getByRole('option', { name: fullName(student) }).click();
  await expect(page).toHaveURL(new RegExp(`alumno=${student.id}`));
  await expectShown(page, { teacherId, paid: false, studentId: student.id });
  await page.goto('/clases?vista=lista&pago=pagada');
  await expect(payField(page)).toHaveValue('pagada');
  await expectShown(page, { paid: true });
});

test('"Cargar más" keeps the order with a filter, and "Back" and the close of the detail keep the filter', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { classSessions } = await read(page, 'classSessions.list', {});
  let teacherId = '';
  let first: { classSessions: Row[]; nextCursor: number | null } | undefined;
  for (const id of new Set((classSessions as Row[]).map((c) => c.teacherId))) {
    first = await read(page, 'classSessions.list', { teacherId: id });
    if (first!.nextCursor) {
      teacherId = id;
      break;
    }
  }
  expect(teacherId).not.toBe('');
  const second = await read(page, 'classSessions.list', {
    teacherId,
    cursor: first!.nextCursor,
  });
  const expected = [...first!.classSessions, ...second.classSessions].map(
    (row: Row) => row.id,
  );
  await page.goto(`/clases?vista=lista&profesor=${teacherId}`);
  await expect(rows(page)).toHaveCount(first!.classSessions.length);
  await listOf(page).getByRole('button', { name: 'Cargar más' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => shownIds(page)).toEqual(expected);
  await rows(page).first().getByRole('link').click();
  await expect(page).toHaveURL(/clase=/);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(
    new RegExp(`\\?vista=lista&profesor=${teacherId}$`),
  );
  await page.getByRole('link', { name: 'Alumnos' }).click();
  await expect(page).toHaveURL(/\/alumnos/);
  await page.locator('a[href^="/alumnos/"]').first().click();
  await expect(page).toHaveURL(/\/alumnos\/./);
  await page.goBack();
  await expect(page).toHaveURL(/\/alumnos$/);
  await page.goBack();
  await expect(page).toHaveURL(
    new RegExp(`\\?vista=lista&profesor=${teacherId}$`),
  );
  await expect(teacherField(page)).toHaveValue(teacherId);
  await expect.poll(() => shownIds(page)).toEqual(expected);
});

test('with no match it says so, and "Limpiar filtros" keeps the text until every class comes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const teacher = await makeTeacher(page);
  await page.goto(`/clases?vista=lista&profesor=${teacher.id}`);
  await expect(
    page.getByText('Ninguna clase coincide con los filtros.'),
  ).toBeVisible();
  const release = await holdList(page);
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(
    page.getByText('Ninguna clase coincide con los filtros.'),
  ).toBeVisible();
  await expect(page.getByText('Todavía no hay clases.')).toHaveCount(0);
  release();
  await expect(rows(page).first()).toBeVisible();
  await expectShown(page);
  await expect(listOf(page)).toBeFocused();
  await expect(page).toHaveURL(/\/clases\?vista=lista$/);
});

test('a mouse press on "Limpiar filtros" while somebody types in "Alumno" still clears the filters', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const teacher = await makeTeacher(page);
  const student = await makeStudent(page);
  await page.goto(
    `/clases?vista=lista&profesor=${teacher.id}&alumno=${student.id}`,
  );
  const clear = page.getByRole('button', { name: 'Limpiar filtros' });
  await expect(clear).toBeVisible();
  await expect(studentField(page)).toHaveValue(student.label);
  await studentField(page).pressSequentially('q');
  const box = (await clear.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page).toHaveURL((url) => !url.searchParams.has('alumno'));
  await page.mouse.up();
  await expect(page).toHaveURL(/\/clases\?vista=lista$/);
  await expectShown(page);
});

test('the old rows are dimmed while a new filter loads, with no end text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const teacher = await makeTeacher(page);
  const { id } = await makeClass(page, teacher, undefined, june);
  await page.goto('/clases?vista=lista');
  await expect(rows(page)).toHaveCount(15);
  await expect(listOf(page)).toHaveCSS('opacity', '1');
  const release = await holdList(page);
  await teacherField(page).selectOption(teacher.id);
  await expect(listOf(page)).toHaveCSS('opacity', '0.6');
  await expect(rows(page)).toHaveCount(15);
  await expect(listOf(page).getByText('No hay más clases.')).toHaveCount(0);
  await expect(
    listOf(page).getByRole('button', { name: 'Cargar más' }),
  ).toHaveCount(0);
  release();
  await expect(rows(page)).toHaveCount(1);
  await expect(listOf(page)).toHaveCSS('opacity', '1');
  await expect(listOf(page).getByText('No hay más clases.')).toBeVisible();
  await remove(page, id);
});

test('an inactive teacher and student can still be chosen', async ({
  page,
}) => {
  const teacher = await makeTeacher(page);
  const student = await makeStudent(page);
  await post(page, 'teachers.active', { id: teacher.id, isActive: false });
  await post(page, 'students.active', { id: student.id, isActive: false });
  await page.goto('/clases?vista=lista');
  await expect(
    teacherField(page).getByRole('option', {
      name: `${teacher.label} (inactivo)`,
    }),
  ).toHaveCount(1);
  await studentField(page).fill(student.lastName);
  await expect(page.getByRole('option', { name: student.label })).toBeVisible();
});

test('a bad address shows every class with empty filters', async ({ page }) => {
  await page.goto('/clases?vista=lista&profesor=x&alumno=x&pago=x');
  await expectShown(page);
  await expect(teacherField(page)).toHaveValue('');
  await expect(studentField(page)).toHaveValue('');
  await expect(payField(page)).toHaveValue('');
});

test('an unknown teacher and student say so, and "Limpiar filtros" takes them away', async ({
  page,
}) => {
  isRefusing = true;
  const id = crypto.randomUUID();
  await page.goto(`/clases?vista=lista&profesor=${id}&alumno=${id}`);
  await expect(teacherField(page).locator('option:checked')).toHaveText(
    'Profesor desconocido',
  );
  await expect(page.getByText('Alumno desconocido.')).toBeVisible();
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(page.getByText('Alumno desconocido.')).toHaveCount(0);
  await expect(teacherField(page)).toHaveValue('');
  expect(searchOf(page)).toBe('?vista=lista');
});

test('a failed list of teachers shows an error under the field, and "Reintentar" loads it', async ({
  page,
}) => {
  const { classSessions } = await read(page, 'classSessions.list', {});
  const row = (classSessions as Row[])[0]!;
  const student = await makeStudent(page);
  let isDown = true;
  await page.route(/teachers\.list/, (route) =>
    isDown ? route.abort() : route.continue(),
  );
  await page.route(/students\.single/, (route) => route.abort());
  await page.goto(
    `/clases?vista=lista&profesor=${row.teacherId}&alumno=${student.id}`,
  );
  /** The list of classes can fail with the teachers, in one batch, so the error is looked for in the box of the field. */
  const box = page
    .getByRole('group')
    .filter({ has: teacherField(page) })
    .locator('..');
  await expect(box.getByRole('alert')).toHaveText(failedText);
  await expect(
    page
      .getByRole('group')
      .filter({ has: studentField(page) })
      .first(),
  ).toContainText(failedText);
  await expect(teacherField(page).locator('option:checked')).toHaveText(
    'Profesor desconocido',
  );
  isDown = false;
  await box.getByRole('button', { name: 'Reintentar' }).click();
  await expect(teacherField(page).locator('option:checked')).toHaveText(
    fullName({ name: row.teacherName, lastName: row.teacherLastName }),
  );
  await expect(teacherField(page)).toBeFocused();
});

/** The list view, with the student `id` in the address, or with none. */
const onStudent = (id: string | null) => (url: URL) =>
  url.searchParams.get('alumno') === id &&
  url.searchParams.get('vista') === 'lista';

test('the student field follows the address, and typing without a choice drops the filter', async ({
  page,
}) => {
  const [a, b] = [await makeStudent(page), await makeStudent(page)] as [
    Person,
    Person,
  ];
  await page.goto(`/clases?vista=lista&alumno=${a.id}`);
  const field = studentField(page);
  await expect(field).toHaveValue(a.label);
  const length = await historyLength(page);
  await field.pressSequentially('x');
  await page.keyboard.press('Escape');
  await expect(field).toHaveValue(a.label);
  await expect(page).toHaveURL(onStudent(a.id));
  expect(await historyLength(page)).toBe(length);

  await field.fill(b.lastName);
  await page.getByRole('option', { name: b.label }).click();
  await expect(page).toHaveURL(onStudent(b.id));
  await expect(field).toHaveValue(b.label);
  expect(await historyLength(page)).toBe(length + 1);
  /** "Back" brings A in while somebody types, so Escape must not bring B back. */
  await field.pressSequentially('x');
  const answered = page.waitForResponse(/students\.single/);
  await page.goBack();
  await expect(page).toHaveURL(onStudent(a.id));
  await answered;
  /** The placeholder says "Cargando…" until A is in the field. */
  await expect(field).toHaveAttribute('placeholder', 'Buscar alumno');
  await page.keyboard.press('Escape');
  await expect(field).toHaveValue(a.label);
  await expect(page).toHaveURL(onStudent(a.id));

  await field.fill('zzz');
  await page.keyboard.press('Tab');
  await expect(field).toHaveValue('');
  await expect(page).toHaveURL(onStudent(null));
  await page.goBack();
  await expect(page).toHaveURL(onStudent(a.id));
  await expect(field).toHaveValue(a.label);

  await field.fill(b.lastName);
  await expect(page.getByRole('option', { name: b.label })).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`alumno=${b.id}`));
  await expect(field).toHaveValue(b.label);
});

for (const colorScheme of themes)
  test(`the filters pass axe and fit 1440 and 320 px, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const { teacherId, student } = await unpaidWithStudent(page);
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 900 });
      isRefusing = false;
      await page.goto(
        `/clases?vista=lista&profesor=${teacherId}&alumno=${student.id}&pago=impaga`,
      );
      await expect(rows(page).first()).toBeVisible();
      /** The fields of a phone are behind the button. */
      if (width === 320)
        await page.getByRole('button', { name: 'Filtros, 3 en uso' }).click();
      await expect(studentField(page)).toHaveValue(fullName(student));
      await expectAccessible(page);
      await expectNoSidewaysScroll(page);
      isRefusing = true;
      await page.goto(`/clases?vista=lista&alumno=${crypto.randomUUID()}`);
      if (width === 320)
        await page.getByRole('button', { name: 'Filtros, 1 en uso' }).click();
      await expect(page.getByText('Alumno desconocido.')).toBeVisible();
      await expect(
        page.getByText('Ninguna clase coincide con los filtros.'),
      ).toBeVisible();
      await expectAccessible(page);
      await expectNoSidewaysScroll(page);
    }
  });
