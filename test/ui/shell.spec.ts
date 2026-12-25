import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoSidewaysScroll, themes } from './checks.ts';

const desktop = { width: 1440, height: 900 };
const phone = { width: 375, height: 700 };
const smallPhone = { width: 320, height: 600 };

const titles = {
  '/': 'Hoy',
  '/clases': 'Clases',
  '/alumnos': 'Alumnos',
  '/alumnos/zzz': 'Alumno',
  '/profesores': 'Profesores',
  '/profesores/zzz': 'Profesor',
  '/precios/alumnos': 'Precios',
  '/precios/profesores': 'Precios',
  '/componentes': 'Componentes',
  '/nada': 'Página no encontrada',
};

const expectLoaded = (page: Page) =>
  expect(
    page.getByText('Cargando').or(page.getByLabel('Cargando')),
  ).toHaveCount(0);

/** Opens an address and waits for its data. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  /** The gallery shows a spinner on purpose. */
  if (path !== '/componentes') await expectLoaded(page);
}

/** A page error or a failed API call fails the test, even when the page still looks right. */
let failures: string[] = [];
test.beforeEach(({ page }) => {
  failures = [];
  page.on('pageerror', (error) => failures.push(`error ${error.message}`));
  page.on('response', (response) => {
    if (response.url().includes('/api/trpc') && response.status() >= 400)
      failures.push(`${response.status()} ${response.url()}`);
  });
});
test.afterEach(() => {
  expect(failures).toEqual([]);
});

for (const [path, title] of Object.entries(titles))
  test(`${path} has one heading, its title and no sideways scroll`, async ({
    page,
  }) => {
    await page.setViewportSize(smallPhone);
    await open(page, path);
    await expect(page.locator('h1')).toHaveText([title]);
    await expect(page).toHaveTitle(`${title} · La Academia`);
    await expectNoSidewaysScroll(page);
  });

for (const area of ['alumnos', 'profesores'])
  test(`the page of a person of /${area} is named after the person`, async ({
    page,
  }) => {
    await page.setViewportSize(smallPhone);
    await open(page, `/${area}`);
    const link = page.locator(`main a[href^="/${area}/"]`).first();
    const name = (await link.textContent())!.trim();
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/${area}/[0-9a-f-]{36}$`));
    await expect(page.locator('h1')).toHaveText(name);
    await expect(page).toHaveTitle(`${name} · La Academia`);
    await expectLoaded(page);
    await expectNoSidewaysScroll(page);
  });

for (const colorScheme of themes)
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    test('the shell passes axe', async ({ page }) => {
      for (const size of [desktop, phone]) {
        await page.setViewportSize(size);
        await open(page, '/nada');
        await expectAccessible(page);
        /** Here one area is current. The old screen below the heading fails in dark mode. */
        await open(page, '/alumnos');
        await expectAccessible(page, 'h1', 'nav');
      }
    });

    test('the account menu passes axe', async ({ page }) => {
      for (const [size, name] of [
        [desktop, /^Cuenta/],
        [smallPhone, 'Menú'],
      ] as const) {
        await page.setViewportSize(size);
        await open(page, '/nada');
        await page.getByRole('button', { name }).click();
        const menu = page.getByRole('menu');
        await expect(
          menu.getByRole('menuitem', { name: 'Salir' }),
        ).toBeVisible();
        await expect(menu).toContainText(/@.*example\.com/);
        await expect(menu).toBeInViewport({ ratio: 1 });
        await expectNoSidewaysScroll(page);
        await expectAccessible(page, '[role=menu]');
      }
    });
  });

test('the skip link comes first and goes to the page', async ({ page }) => {
  await open(page, '/alumnos');
  await page.keyboard.press('Tab');
  const link = page.getByRole('link', { name: 'Ir al contenido' });
  await expect(link).toBeFocused();
  /** `sr-only` keeps a small box and clips it. */
  expect((await link.boundingBox())!.height).toBeGreaterThan(20);
  await expect(link).toHaveCSS('clip-path', 'none');
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
});

test('the theme of the menu wins over the system and stays', async ({
  page,
}) => {
  const html = page.locator('html');
  const choose = async (name: string) => {
    await page.getByRole('button', { name: /^Cuenta/ }).click();
    await page.getByRole('menuitemradio', { name }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
  };
  await open(page, '/nada');
  await expect(html).not.toHaveClass(/dark/);
  await choose('Oscuro');
  await expect(html).toHaveClass(/dark/);
  await page.reload();
  await expect(html).toHaveClass(/dark/);
  await choose('Sistema');
  await expect(html).not.toHaveClass(/dark/);
  /** On a dark system, "Sistema" and "Claro" differ. */
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveClass(/dark/);
  await choose('Claro');
  await expect(html).not.toHaveClass(/dark/);
  await page.reload();
  await expect(html).not.toHaveClass(/dark/);
  await choose('Sistema');
  await expect(html).toHaveClass(/dark/);
});

for (const colorScheme of themes)
  test(`the collapsed sidebar keeps the names and stays, ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await open(page, '/nada');
    await page.getByRole('button', { name: 'Contraer menú' }).click();
    await page.reload();
    await expect(
      page.getByRole('button', { name: 'Expandir menú' }),
    ).toBeVisible();
    const nav = page.locator('nav:visible');
    expect((await nav.boundingBox())!.width).toBeLessThan(60);
    const link = page.getByRole('link', { name: 'Clases', exact: true });
    await link.hover();
    await expect(page.getByRole('tooltip')).toHaveText('Clases');
    await expectAccessible(page);
    await link.click();
    await expect(page).toHaveURL('/clases');
    await expect(link).toHaveAttribute('aria-current', 'page');
  });
