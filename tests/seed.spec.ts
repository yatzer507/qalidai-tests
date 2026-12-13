import { expect, test } from '@playwright/test';
import { data } from '../src/data';

/**
 * Prueba semilla para los agentes de Playwright.
 * El planner la ejecuta para quedar con la app abierta en el punto de partida de las historias
 * (catálogo con sesión iniciada) y el generator la usa como ejemplo de estilo.
 * La URL sale del ambiente activo (TEST_ENV / BASE_URL), nunca está escrita aquí.
 */
test('semilla: cliente con sesión iniciada en el catálogo', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('username').fill(data.user('estandar').username);
  await page.getByTestId('password').fill(data.user('estandar').password);
  await page.getByTestId('login-button').click();
  await expect(page.getByTestId('title')).toHaveText('Products');
});
