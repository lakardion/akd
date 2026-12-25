import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page, type Response } from '@playwright/test';

export const themes = ['light', 'dark'] as const;

/**
 * Checks the WCAG A and AA rules, on the whole page or only on the parts of `include`.
 * axe cannot judge the contrast of a text that a scroll box cuts off, and does not count it as a violation. So the window is very high during the check, and a text that is still cut off fails.
 */
export async function expectAccessible(page: Page, ...include: string[]) {
  const size = page.viewportSize()!;
  await page.setViewportSize({ ...size, height: 5000 });
  const axe = new AxeBuilder({ page }).withTags([
    'wcag2a',
    'wcag2aa',
    'wcag21a',
    'wcag21aa',
    'wcag22aa',
  ]);
  for (const part of include) axe.include(part);
  const { violations, incomplete } = await axe.analyze();
  await page.setViewportSize(size);
  const problems = [
    ...violations.flatMap(({ id, nodes }) =>
      nodes.map((node) => [id, node.target.join(' '), node.failureSummary]),
    ),
    ...incomplete.flatMap(({ nodes }) =>
      nodes
        .filter(
          ({ any }) => any[0]?.data?.messageKey === 'elmPartiallyObscured',
        )
        .map((node) => ['cut off', node.target.join(' ')]),
    ),
  ];
  expect(problems).toEqual([]);
}

/** Neither the window, nor `main`, which scrolls in its place, nor an open menu, nor a scroll box inside `main` is wider than its box. */
export async function expectNoSidewaysScroll(page: Page) {
  const tooWide = await page.evaluate(() => {
    const inner = [...document.querySelectorAll('main *')].filter((box) =>
      ['auto', 'scroll'].includes(getComputedStyle(box).overflowX),
    );
    const boxes = [
      ...document.querySelectorAll('html, main, [role=menu]'),
      ...inner,
    ];
    return boxes
      .filter((box) => box.scrollWidth > box.clientWidth)
      .map(
        (box) =>
          `${box.tagName}.${box.className} ${box.scrollWidth} > ${box.clientWidth}`,
      );
  });
  expect(tooWide).toEqual([]);
}

/**
 * A page error or a failed API call fails the test, even when the page still looks right. `isExpected` names a response that a test refuses on purpose.
 */
export function failOnPageFailures(
  isExpected?: (response: Response) => boolean,
) {
  let failures: string[] = [];
  test.beforeEach(({ page }) => {
    failures = [];
    page.on('pageerror', (error) => failures.push(`error ${error.message}`));
    page.on('response', (response) => {
      if (
        response.url().includes('/api/trpc') &&
        response.status() >= 400 &&
        !isExpected?.(response)
      )
        failures.push(`${response.status()} ${response.url()}`);
    });
  });
  test.afterEach(() => {
    expect(failures).toEqual([]);
  });
}
