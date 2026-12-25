import { expect, test, type Page } from '@playwright/test';
import type { Teacher } from '../../src/components/teacher-actions.tsx';
import {
  addMonths,
  classesText,
  day,
  fullName,
  instant,
  isoDay,
  money,
  moneyText,
  monthName,
  thisMonth,
} from '../../src/format.ts';
import { answer, makeStudent, makeTeacher, post, read, refuse } from './api.ts';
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
  (response) =>
    isRefusing &&
    /teachers\.single|teacherPayments\.(quote|create)/.test(response.url()),
);

type Row = { id: string; date: string; isGiven: boolean; total: string };

const teachers = (page: Page): Promise<Teacher[]> =>
  read(page, 'teachers.list');
const unpaidOf = (page: Page, teacherId: string): Promise<Row[]> =>
  read(page, 'classSessions.unpaid', { teacherId });
const list = (page: Page) =>
  page.getByRole('region', { name: 'Clases sin pagar' });
const rowBoxes = (page: Page) =>
  list(page).getByRole('listitem').getByRole('checkbox');
const summary = (page: Page) =>
  page.getByRole('status').filter({ hasText: /clase/ });
const lastMonth = addMonths(thisMonth(), -1);
const payButton = (page: Page) =>
  page.getByRole('button', { name: 'Registrar pago' });
const asking = (page: Page) => page.getByRole('alertdialog');
const dayBox = (page: Page) =>
  page.getByRole('textbox', { name: 'Fecha del pago' });
/** `20/mm/aaaa` of last month. */
const typedDay = `20/${lastMonth.slice(5)}/${lastMonth.slice(0, 4)}`;
const title = (month: string) => {
  const name = monthName(month);
  return name.charAt(0).toUpperCase() + name.slice(1);
};
const monthOf = (row: Row) => isoDay(new Date(row.date)).slice(0, 7);

/** The first teacher with classes due now. */
const dueTeacher = async (page: Page) =>
  (await teachers(page)).find((t) => t.dueClasses > 0)!;

/** A teacher with at least two given classes in one month, and a coming class. */
async function groupTeacher(page: Page) {
  for (const teacher of await teachers(page)) {
    if (!teacher.comingClasses) continue;
    const rows = await unpaidOf(page, teacher.id);
    const given = rows.filter((row) => row.isGiven).map(monthOf);
    const month = given.find(
      (one) => given.filter((m) => m === one).length > 1,
    );
    if (month) return { teacher, rows, month };
  }
  throw new Error('The demo data has no such teacher.');
}

/** Many classes that are all coming, so that nothing is chosen and no quote is asked. */
const manyComing = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: crypto.randomUUID(),
    date: new Date(Date.UTC(2099, 0, 1 + i, 12)).toISOString(),
    hours: '1.00',
    teacherRate: '1000.00',
    studentCount: 1,
    total: '1000.00',
    isGiven: false,
    students: [
      { id: crypto.randomUUID(), name: 'Prueba', lastName: `Zeta${i}` },
    ],
  }));
const manyDates = (count: number) =>
  Array.from({ length: count }, (_, i) => `${i}.date`);

/** A class of 1 h on the 15th of last month, with a new student. Returns its id. */
async function makeClass(page: Page, teacherId: string, time = '12:00') {
  const student = await makeStudent(page);
  const rates = await read(page, 'rates.hourRates', { type: 'TEACHER' });
  const response = await post(
    page,
    'classSessions.create',
    {
      date: instant(`${lastMonth}-15`, time).toISOString(),
      hours: '1',
      teacherId,
      teacherRateId: rates.find((row: { rate: string }) => Number(row.rate) > 0)
        .id,
      students: [{ studentId: student.id, rate: '1000.00' }],
    },
    ['date'],
  );
  return (await response.json()).result.data.json.id as string;
}
const payByApi = (page: Page, teacherId: string, ids: string[]) =>
  post(
    page,
    'teacherPayments.create',
    {
      teacherId,
      classSessionIds: ids,
      date: new Date().toISOString(),
      paymentMethod: 'CASH',
    },
    ['date'],
  );
/** A teacher with two classes of last month, on the page of the payment. */
async function twoClasses(page: Page) {
  const teacher = await makeTeacher(page);
  const ids = [
    await makeClass(page, teacher.id),
    await makeClass(page, teacher.id, '13:00'),
  ];
  await page.goto(`/profesores/${teacher.id}/pago`);
  await expect(rowBoxes(page)).toHaveCount(2);
  await expect(summary(page)).toContainText('$');
  return { teacher, ids };
}

/** Turns the checkbox of a group on or off, from any of its three states. */
async function setGroup(box: ReturnType<Page['locator']>, isOn: boolean) {
  for (let i = 0; i < 2; i++)
    if ((await box.getAttribute('aria-checked')) !== String(isOn))
      await box.click();
}

test('the start choice is what is due now, and the total follows it', async ({
  page,
}) => {
  const teacher = await dueTeacher(page);
  await page.goto(`/profesores/${teacher.id}/pago`);
  await expect(rowBoxes(page).first()).toBeVisible();
  await expect(
    rowBoxes(page).and(page.locator('[aria-checked=true]')),
  ).toHaveCount(teacher.dueClasses);
  await expect(summary(page)).toContainText(classesText(teacher.dueClasses));
  await expect(summary(page)).toContainText(money(teacher.dueAmount));

  /** Only the class of 2020 is chosen. One that is not given yet runs now, and the groups are in the order of the months. */
  const [first, second, third] = await unpaidOf(page, teacher.id);
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  const rows = [
    { ...first!, date: '2020-03-02T12:00:00.000Z', isGiven: true },
    { ...second!, date: at(-60_000), isGiven: false },
    { ...third!, date: at(0), isGiven: true },
  ];
  await answer(page, 'classSessions.unpaid', rows, [
    '0.date',
    '1.date',
    '2.date',
  ]);
  await page.reload();
  await expect(rowBoxes(page)).toHaveCount(3);
  await expect(
    rowBoxes(page).and(page.locator('[aria-checked=true]')),
  ).toHaveCount(1);
  await expect(rowBoxes(page).first()).toBeChecked();
  const names = await list(page)
    .getByRole('region')
    .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')));
  expect(names).toEqual([
    title('2020-03'),
    title(thisMonth()),
    'Clases futuras',
  ]);
  const quote = await read(page, 'teacherPayments.quote', {
    teacherId: teacher.id,
    classSessionIds: [first!.id],
  });
  await expect(summary(page)).toContainText(classesText(1));
  await expect(summary(page)).toContainText(money(quote.value));
});

test('the classes are in a group for each month, and the coming ones last', async ({
  page,
}) => {
  const { teacher, rows } = await groupTeacher(page);
  const months = [
    ...new Set(rows.filter((row) => row.isGiven).map(monthOf)),
  ].map(title);
  await page.goto(`/profesores/${teacher.id}/pago`);
  const groups = list(page).getByRole('region');
  await expect(groups).toHaveCount(months.length + 1);
  const names = await groups.evaluateAll((all) =>
    all.map((one) => one.getAttribute('aria-label')),
  );
  expect(names).toEqual([...months, 'Clases futuras']);
});

test('a group has a checkbox with a mixed state, and the total follows the choice', async ({
  page,
}) => {
  const { teacher, rows, month } = await groupTeacher(page);
  await page.goto(`/profesores/${teacher.id}/pago`);
  const group = list(page).getByRole('region', { name: title(month) });
  const head = group.getByRole('checkbox').first();
  const inGroup = group.getByRole('listitem').getByRole('checkbox');
  await expect(inGroup.first()).toBeVisible();
  for (const other of await list(page).getByRole('region').all())
    await setGroup(other.getByRole('checkbox').first(), false);
  await expect(summary(page)).toContainText(money(0));
  await expect(summary(page)).toContainText(classesText(0));

  const count = await inGroup.count();
  const ids = rows
    .filter((row) => row.isGiven && monthOf(row) === month)
    .map((row) => row.id);
  expect(ids).toHaveLength(count);
  const quote = await read(page, 'teacherPayments.quote', {
    teacherId: teacher.id,
    classSessionIds: ids,
  });
  await head.click();
  await expect(head).toBeChecked();
  await expect(group).toContainText(`${count} de ${classesText(count)}`);
  await expect(summary(page)).toContainText(money(quote.value));

  await inGroup.first().click();
  await expect(head).toHaveAttribute('aria-checked', 'mixed');
  await expect(group).toContainText(`${count - 1} de ${classesText(count)}`);
  await head.click();
  await expect(head).toBeChecked();
  await head.click();
  await expect(head).not.toBeChecked();
  await expect(group).toContainText(`0 de ${classesText(count)}`);
  await expect(summary(page)).toContainText(money(0));

  const coming = list(page).getByRole('region', { name: 'Clases futuras' });
  await coming.getByRole('checkbox').first().click();
  await expect(summary(page)).toContainText('futura');
});

test('a failed quote shows no old amount, and a failed load shows no total', async ({
  page,
}) => {
  const teacher = (await teachers(page)).find(
    (t) => t.dueClasses > 0 && t.givenClasses + t.comingClasses > t.dueClasses,
  )!;
  let isAborting = false;
  await page.route(/teacherPayments\.quote/, (route) =>
    isAborting ? route.abort() : route.continue(),
  );
  await page.goto(`/profesores/${teacher.id}/pago`);
  await expect(summary(page)).toContainText(money(teacher.dueAmount));
  isAborting = true;
  const checked = await rowBoxes(page).evaluateAll((all) =>
    all.map((one) => one.getAttribute('aria-checked') === 'true'),
  );
  const added = checked.indexOf(false);
  await rowBoxes(page).nth(added).click();
  await expect(summary(page).getByRole('alert')).toBeVisible();
  await expect(summary(page)).not.toContainText('$');
  isAborting = false;
  const rows = await unpaidOf(page, teacher.id);
  const quote = await read(page, 'teacherPayments.quote', {
    teacherId: teacher.id,
    classSessionIds: rows
      .filter((_, i) => checked[i] || i === added)
      .map((row) => row.id),
  });
  await summary(page).getByRole('button', { name: 'Reintentar' }).click();
  await expect(summary(page)).toContainText(money(quote.value));

  const count = await rowBoxes(page).count();
  let isFailing = true;
  await page.route(/classSessions\.unpaid/, (route) =>
    isFailing ? route.abort() : route.continue(),
  );
  await page.evaluate(() =>
    window.dispatchEvent(new Event('visibilitychange')),
  );
  await expect(list(page).getByRole('alert')).toBeVisible();
  await expect(rowBoxes(page)).toHaveCount(count);
  await page.reload();
  await expect(list(page).getByRole('alert')).toBeVisible();
  const box = page.getByRole('status').filter({ hasText: '—' });
  await expect(box).toBeVisible();
  await expect(box).not.toContainText('$');
  await expect(box).not.toContainText('clase');
  isFailing = false;
  await list(page).getByRole('button', { name: 'Reintentar' }).click();
  await expect(list(page).getByRole('alert')).toHaveCount(0);
});

test('a teacher with no classes says so, and an unknown one does not exist', async ({
  page,
}) => {
  const { id } = await makeTeacher(page);
  await page.goto(`/profesores/${id}/pago`);
  await expect(page.getByText('No tiene clases sin pagar.')).toBeVisible();
  await expect(summary(page)).toContainText(money(0));
  await expect(payButton(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page).toHaveURL(new RegExp(`/profesores/${id}$`));
  isRefusing = true;
  await page.goto('/profesores/00000000-0000-4000-8000-000000000000/pago');
  await expect(page.getByText('El profesor no existe.')).toBeVisible();
});

for (const colorScheme of themes)
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    test('the page passes axe and does not scroll sideways', async ({
      page,
    }) => {
      const { teacher } = await groupTeacher(page);
      for (const size of [
        { width: 1440, height: 900 },
        { width: 320, height: 700 },
      ]) {
        await page.setViewportSize(size);
        await page.goto(`/profesores/${teacher.id}/pago`);
        await expect(rowBoxes(page).first()).toBeVisible();
        await expect(summary(page)).toContainText('$');
        await expectNoSidewaysScroll(page);
        await expectAccessible(page);
        await dayBox(page).fill('');
        for (const group of await list(page).getByRole('region').all())
          await setGroup(group.getByRole('checkbox').first(), false);
        await payButton(page).click();
        await expect(page.getByText('Elegí una fecha.')).toBeVisible();
        await expect(page.getByText('Elegí al menos una clase.')).toBeVisible();
        await expectNoSidewaysScroll(page);
        await expectAccessible(page);
        await page.getByRole('button', { name: 'Cancelar' }).click();
        await expect(asking(page)).toBeVisible();
        await expectNoSidewaysScroll(page);
        await expectAccessible(page, '[role=alertdialog]');
      }
    });
  });

test('on a phone a focused checkbox is between the sticky head and the total', async ({
  page,
}) => {
  const rows = manyComing(30);
  await answer(page, 'classSessions.unpaid', rows, manyDates(30));
  await page.setViewportSize({ width: 375, height: 600 });
  const { id } = await dueTeacher(page);
  await page.goto(`/profesores/${id}/pago`);
  const total = summary(page);
  await expect(rowBoxes(page)).toHaveCount(30);
  await expect(total).toBeInViewport({ ratio: 1 });
  expect(
    await page
      .locator('main')
      .evaluate((main) => main.scrollHeight - main.clientHeight),
  ).toBeGreaterThan(500);

  /** The errors make the box of the total higher. */
  await dayBox(page).fill('');
  await payButton(page).click();
  await expect(page.getByText('Elegí al menos una clase.')).toBeVisible();
  await expect(dayBox(page)).toBeFocused();

  /** The gap under the focused checkbox and over the total, and the gap under the head. */
  const gaps = () =>
    page.evaluate(() => {
      const box = document.activeElement!.getBoundingClientRect();
      const status = document.querySelector('[role=status]')!;
      const head =
        document.activeElement!.closest('section')!.firstElementChild!;
      return {
        total: status.parentElement!.getBoundingClientRect().top - box.bottom,
        head: box.top - head.getBoundingClientRect().bottom,
      };
    });
  await rowBoxes(page).first().focus();
  for (let i = 0; i < 29; i++) {
    await page.keyboard.press('Tab');
    expect((await gaps()).total).toBeGreaterThanOrEqual(0);
  }
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Shift+Tab');
    expect((await gaps()).head).toBeGreaterThanOrEqual(0);
  }
});

test('the total stays in view at both sizes', async ({ page }) => {
  await answer(page, 'classSessions.unpaid', manyComing(40), manyDates(40));
  const { id } = await dueTeacher(page);
  for (const size of [
    { width: 375, height: 600 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(size);
    await page.goto(`/profesores/${id}/pago`);
    await expect(rowBoxes(page)).toHaveCount(40);
    const main = page.locator('main');
    expect(
      await main.evaluate((el) => el.scrollHeight - el.clientHeight),
    ).toBeGreaterThan(500);
    await main.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(summary(page)).toBeInViewport({ ratio: 1 });
    await expect(payButton(page)).toBeInViewport({ ratio: 1 });
    await main.evaluate((el) => el.scrollTo(0, 0));
    await expect(summary(page)).toBeInViewport({ ratio: 1 });
    await expect(payButton(page)).toBeInViewport({ ratio: 1 });
  }
});

test('saving pays the chosen classes, goes to the history and can be undone', async ({
  page,
}) => {
  const teacher = await makeTeacher(page);
  const classId = await makeClass(page, teacher.id);
  const [{ total }] = (await unpaidOf(page, teacher.id)) as [Row];
  const sent = { create: 0, quote: 0 };
  page.on('request', (request) => {
    if (/teacherPayments\.create/.test(request.url())) sent.create++;
    if (/teacherPayments\.quote/.test(request.url())) sent.quote++;
  });
  await page.goto(`/profesores/${teacher.id}/pago`);
  await expect(summary(page)).toContainText(money(total));
  await page.getByRole('radio', { name: 'Transferencia' }).click();
  await payButton(page).click();
  await expect(
    page.getByText(
      `Pagaste ${moneyText(total)} a ${fullName(teacher)} por 1 clase.`,
    ),
  ).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/profesores/${teacher.id}$`));
  expect(sent).toEqual({ create: 1, quote: 1 });
  const rows = page
    .locator('#historial')
    .getByRole('row')
    .filter({ has: page.getByRole('cell') });
  await expect(rows.filter({ hasText: 'Transferencia · 1 clase' })).toHaveCount(
    1,
  );
  await expect(
    page
      .locator('[data-slot=person-pane]')
      .getByRole('button', { name: 'Registrar pago' }),
  ).toBeDisabled();
  await expect(page.locator('#contenido:focus')).toHaveCount(1);
  await page
    .getByRole('button', {
      name: `Deshacer el pago de ${moneyText(total)} del ${day(new Date())}`,
    })
    .click();
  await page.getByRole('button', { name: 'Deshacer pago' }).click();
  await expect(rows).toHaveCount(0);
  await page.goto(`/profesores/${teacher.id}?mes=${lastMonth}`);
  await expect(rows.first()).toContainText('Sin pagar');
  await page.goto(`/profesores/${teacher.id}/pago`);
  await expect(rowBoxes(page).first()).toBeChecked();
  expect((await unpaidOf(page, teacher.id))[0]!.id).toBe(classId);
});

/** Opens the page with the link of the teacher page, so that "Back" is a step of the router. */
async function openByLink(page: Page, teacherId: string) {
  await page.goto(`/profesores/${teacherId}`);
  await page.getByRole('link', { name: 'Registrar pago' }).click();
  await expect(page).toHaveURL(`/profesores/${teacherId}/pago`);
  await expect(rowBoxes(page).first()).toBeVisible();
  await expect(summary(page)).toContainText('$');
}

test('a changed choice asks before it leaves, by "Back", the link or "Cancelar"', async ({
  page,
}) => {
  const teacher = await makeTeacher(page);
  await makeClass(page, teacher.id);
  await makeClass(page, teacher.id, '13:00');
  const leaves = [
    () => page.goBack(),
    () => page.getByRole('link', { name: fullName(teacher) }).click(),
    () => page.getByRole('button', { name: 'Cancelar' }).click(),
  ];
  for (const leave of leaves) {
    await openByLink(page, teacher.id);
    await rowBoxes(page).first().click();
    await expect(summary(page)).toContainText(classesText(1));
    await leave();
    await expect(asking(page)).toContainText('El pago no se registró.');
    await asking(page).getByRole('button', { name: 'Seguir editando' }).click();
    await expect(asking(page)).toBeHidden();
    await expect(page).toHaveURL(`/profesores/${teacher.id}/pago`);
    await expect(rowBoxes(page).first()).not.toBeChecked();
    await expect(rowBoxes(page).last()).toBeChecked();
    await leave();
    await asking(page)
      .getByRole('button', { name: 'Descartar cambios' })
      .click();
    await expect(page).toHaveURL(`/profesores/${teacher.id}`);
  }
});

test('a choice put back asks nothing, and another method or an empty day asks', async ({
  page,
}) => {
  const teacher = await makeTeacher(page);
  await makeClass(page, teacher.id);
  await openByLink(page, teacher.id);
  const cancel = page.getByRole('button', { name: 'Cancelar' });
  await rowBoxes(page).first().click();
  await rowBoxes(page).first().click();
  await page.getByRole('radio', { name: 'Transferencia' }).click();
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await cancel.click();
  await expect(page).toHaveURL(`/profesores/${teacher.id}`);

  await openByLink(page, teacher.id);
  await page.getByRole('radio', { name: 'Transferencia' }).click();
  await cancel.click();
  await expect(asking(page)).toBeVisible();
  await asking(page).getByRole('button', { name: 'Seguir editando' }).click();
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await dayBox(page).fill('');
  await cancel.click();
  await expect(asking(page)).toBeVisible();
});

test('during the save "Back" does nothing, and the page leaves with a fresh history', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const teacher = await makeTeacher(page);
  await makeClass(page, teacher.id);
  await openByLink(page, teacher.id);
  await page.getByRole('radio', { name: 'Transferencia' }).click();
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/teacherPayments\.create/, async (route) => {
    await held;
    await route.continue();
  });
  await payButton(page).click();
  await expect(
    page.getByRole('button', { name: 'Registrando…' }),
  ).toBeVisible();
  await page.goBack();
  await expect(asking(page)).toHaveCount(0);
  await expect(page).toHaveURL(`/profesores/${teacher.id}/pago`);

  let releaseHistory = () => {};
  const heldHistory = new Promise<void>(
    (resolve) => (releaseHistory = resolve),
  );
  await page.route(/teachers\.history/, async (route) => {
    await heldHistory;
    await route.continue();
  });
  release();
  await expect(page.getByText(/^Pagaste /)).toBeVisible();
  await expect(page).toHaveURL(`/profesores/${teacher.id}`);
  await expect(asking(page)).toHaveCount(0);
  const history = page.locator('#historial');
  await expect(history).toContainText('Cargando');
  await expect(history).not.toContainText('Sin pagar');
  releaseHistory();
  await expect(history).toContainText('Transferencia · 1 clase');
});

test.describe('far from Argentina', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });

  test('the day is in Argentina, one press saves a typed day, and "Back" skips the page', async ({
    page,
  }) => {
    const teacher = await makeTeacher(page);
    await makeClass(page, teacher.id);
    await page.goto('/profesores');
    await page.goto(`/profesores/${teacher.id}/pago`);
    await expect(summary(page)).toContainText('$');
    await dayBox(page).fill(typedDay);
    await payButton(page).click();
    await expect(page).toHaveURL(new RegExp(`\\?mes=${lastMonth}$`));
    const entries = await read(page, 'teachers.history', {
      teacherId: teacher.id,
      month: lastMonth,
    });
    expect(
      entries.find((entry: { type: string }) => entry.type === 'payment').date,
    ).toBe(instant(`${lastMonth}-20`).toISOString());
    await page.goBack();
    await expect(page).toHaveURL(/\/profesores$/);
  });
});

test('a class that was paid elsewhere shows the reason at the save, and a second press saves', async ({
  page,
}) => {
  const { teacher, ids } = await twoClasses(page);
  await dayBox(page).fill(typedDay);
  await page.getByRole('radio', { name: 'Transferencia' }).click();
  isRefusing = true;
  await refuse(page, /teacherPayments\.create/, 'No se puede pagar.');
  await payButton(page).click();
  await expect(page.getByText('No se puede pagar.')).toBeVisible();
  await page.unroute(/teacherPayments\.create/);
  await expect(payButton(page)).toBeEnabled();
  await payByApi(page, teacher.id, [ids[0]!]);
  await payButton(page).click();
  await expect(page.getByText('Hay una clase repetida')).toBeVisible();
  await expect(rowBoxes(page)).toHaveCount(1);
  await expect(dayBox(page)).toHaveValue(typedDay);
  await expect(
    page.getByRole('radio', { name: 'Transferencia' }),
  ).toBeChecked();
  const [left] = await unpaidOf(page, teacher.id);
  await expect(summary(page)).toContainText(money(left!.total));
  isRefusing = false;
  await payButton(page).click();
  await expect(page.getByText(/^Pagaste /)).toBeVisible();
});

test('a class that was paid elsewhere shows the reason at the quote, until the choice changes', async ({
  page,
}) => {
  const { teacher, ids } = await twoClasses(page);
  await payByApi(page, teacher.id, [ids[1]!]);
  isRefusing = true;
  await rowBoxes(page).first().click();
  await expect(page.getByText('Hay una clase repetida')).toBeVisible();
  await expect(rowBoxes(page)).toHaveCount(1);
  await expect(page.getByText('Hay una clase repetida')).toBeVisible();
  await rowBoxes(page).first().click();
  await expect(page.getByText('Hay una clase repetida')).toHaveCount(0);
  const [left] = await unpaidOf(page, teacher.id);
  await expect(summary(page)).toContainText(money(left!.total));
});

test('missing fields show their text, focus the first one and send nothing', async ({
  page,
}) => {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  await twoClasses(page);
  await dayBox(page).fill('');
  await payButton(page).click();
  await expect(page.getByText('Elegí una fecha.')).toBeVisible();
  await expect(dayBox(page)).toBeFocused();
  /** With no day, the choice of one class asks for no total. */
  await rowBoxes(page).first().click();
  await expect(summary(page)).toContainText(classesText(1));
  await rowBoxes(page).last().click();
  await expect(summary(page)).toContainText(classesText(0));
  await dayBox(page).fill(typedDay);
  await payButton(page).click();
  const head = list(page)
    .getByRole('region')
    .first()
    .getByRole('checkbox')
    .first();
  await expect(head).toBeFocused();
  await expect(head).toHaveAccessibleDescription('Elegí al menos una clase.');
  expect(urls.filter((url) => /teacherPayments\.create/.test(url))).toEqual([]);
  expect(urls.filter((url) => /teacherPayments\.quote/.test(url))).toHaveLength(
    1,
  );
});
