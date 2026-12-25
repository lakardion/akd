import { expect, test } from '@playwright/test';
import { expectAccessible, themes } from './checks.ts';

/** The button of each part that opens, and the role of what it opens. */
const parts = [
  ['Acciones de Acuña Abril', 'menu'],
  ['Agregar alumno', 'dialog'],
  ['Abrir diálogo', 'dialog'],
  ['Eliminar alumno', 'alertdialog'],
  ['Abrir campos', 'dialog'],
  ['Abrir ventana', 'dialog'],
] as const;

for (const colorScheme of themes)
  for (const width of [1440, 375])
    test.describe(`${colorScheme}, ${width} px`, () => {
      test.use({ colorScheme, viewport: { width, height: 800 } });

      test('the closed parts pass axe', async ({ page }) => {
        await page.goto('/componentes');
        await expect(page.locator('h1')).toHaveText('Componentes');
        await expect(
          page.getByRole('heading', { name: 'Historial' }),
        ).toBeVisible();
        await expectAccessible(page);
      });

      for (const [name, role] of parts)
        test(`«${name}» opens a ${role} that passes axe`, async ({ page }) => {
          await page.goto('/componentes');
          await page.getByRole('button', { name, exact: true }).first().click();
          await expect(page.getByRole(role)).toBeInViewport({ ratio: 1 });
          await expectAccessible(page, `[role=${role}]`);
          await page.keyboard.press('Escape');
          await expect(page.getByRole(role)).toBeHidden();
        });

      test('the tooltip passes axe', async ({ page }) => {
        await page.goto('/componentes');
        await page.getByRole('button', { name: 'Con ayuda' }).hover();
        await expect(page.getByRole('tooltip')).toBeVisible();
        await expectAccessible(page, '[role=tooltip]');
      });

      test('the three toasts pass axe', async ({ page }) => {
        await page.goto('/componentes');
        for (const name of ['Con «Deshacer»', 'Con enlace', 'Con error'])
          await page.getByRole('button', { name, exact: true }).click();
        const region = page.locator('[data-slot=toast-region]');
        await expect(region.getByText('El alumno no existe.')).toBeVisible();
        await expectAccessible(page, '[data-slot=toast-region]');
      });

      test('the sheet with its error passes axe', async ({ page }) => {
        await page.goto('/componentes');
        await page
          .getByRole('button', { name: 'Agregar alumno', exact: true })
          .first()
          .click();
        await page.getByRole('button', { name: 'Guardar alumno' }).click();
        await expect(page.getByText('Escribí el apellido.')).toBeVisible();
        await expectAccessible(page, '[role=dialog]');
      });
    });
