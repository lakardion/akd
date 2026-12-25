import { expect, type Page } from '@playwright/test';
import { fullName, instant } from '../../src/format.ts';

const headers = { 'X-Requested-With': 'XMLHttpRequest' };
/** Tells superjson which paths are dates. */
const datesMeta = (dates: string[]) => ({
  values: Object.fromEntries(dates.map((d) => [d, ['Date']])),
});

export const read = async (
  page: Page,
  proc: string,
  input?: object,
  dates: string[] = [],
) => {
  const query = input
    ? `?input=${encodeURIComponent(JSON.stringify({ json: input, meta: datesMeta(dates) }))}`
    : '';
  const response = await page.request.get(`/api/trpc/${proc}${query}`, {
    headers,
  });
  return (await response.json()).result.data.json;
};
/** A refused call fails the test. */
export const post = async (
  page: Page,
  proc: string,
  json: object,
  dates: string[] = [],
) => {
  const response = await page.request.post(`/api/trpc/${proc}`, {
    headers,
    data: {
      json,
      meta: datesMeta(dates),
    },
  });
  expect(response.ok()).toBe(true);
  return response;
};
/** Answers the calls of `procedure` with a refusal, in the form of the batch link and superjson. */
export const refuse = (page: Page, procedure: RegExp, message: string) =>
  page.route(procedure, (route) =>
    route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          error: {
            json: {
              message,
              code: -32600,
              data: { code: 'BAD_REQUEST', httpStatus: 400 },
            },
          },
        },
      ]),
    }),
  );

/** A person with no payment and no class, with a name that no other has. */
async function makePerson(page: Page, procedure: string) {
  const suffix = Math.random().toString(36).slice(2, 8);
  const person = { name: 'Prueba', lastName: `Zeta${suffix}` };
  const response = await post(page, procedure, person);
  const { id } = (await response.json()).result.data.json;
  return { id: id as string, ...person, label: fullName(person) };
}

export const makeStudent = (page: Page) => makePerson(page, 'students.create');
export const makeTeacher = (page: Page) => makePerson(page, 'teachers.create');
export type Person = Awaited<ReturnType<typeof makeTeacher>>;

/** Makes a class of 2 h, by default in 2099, with its own teacher price. */
export async function makeClass(
  page: Page,
  teacher: Person,
  student?: Person,
  date = instant('2099-03-05', '21:30'),
) {
  const description = `Precio ${teacher.lastName}`;
  const { result } = await (
    await post(page, 'rates.createHourRate', {
      type: 'TEACHER',
      description,
      rate: '500',
    })
  ).json();
  const teacherRateId: string = result.data.json.id;
  const created = await post(
    page,
    'classSessions.create',
    {
      date: date.toISOString(),
      hours: '2',
      teacherId: teacher.id,
      teacherRateId,
      students: student ? [{ studentId: student.id, rate: '1000' }] : [],
    },
    ['date'],
  );
  const id: string = (await created.json()).result.data.json.id;
  return { id, date, description, teacherRateId };
}

/** Replaces the answer of one procedure. `dates` are the paths of the values that are dates. The call can travel in a batch, so only its own answer changes. */
export const answer = (
  page: Page,
  procedure: string,
  data: unknown,
  dates: string[] = [],
) =>
  page.route(new RegExp(procedure.replace('.', '\\.')), async (route) => {
    const response = await route.fetch();
    const names = decodeURIComponent(
      new URL(route.request().url()).pathname.split('/api/trpc/')[1]!,
    ).split(',');
    const body = await response.json();
    body[names.indexOf(procedure)] = {
      result: {
        data: {
          json: data,
          meta: datesMeta(dates),
        },
      },
    };
    await route.fulfill({ response, json: body });
  });

type Student = {
  debtHours: string;
  debtAmount: string;
  name?: string;
  lastName?: string;
};

/** A row of `list` or `range`, with the dates still to be told to `answer`. */
export const makeRow = (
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

export const noDebt = { debtHours: '0.00', debtAmount: '0.00' };
export const debt = { debtHours: '2.00', debtAmount: '475000.00' };
