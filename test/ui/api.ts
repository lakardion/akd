import { expect, type Page } from '@playwright/test';

const headers = { 'X-Requested-With': 'XMLHttpRequest' };

export const read = async (page: Page, proc: string, input?: object) => {
  const query = input
    ? `?input=${encodeURIComponent(JSON.stringify({ json: input }))}`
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
      meta: { values: Object.fromEntries(dates.map((d) => [d, ['Date']])) },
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
