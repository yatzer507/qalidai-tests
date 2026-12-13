import { expect } from '@playwright/test';
import { data } from '../data';
import { Given, Then, When } from './fixtures';

Given('que el cliente está en la página de inicio de sesión', async ({ loginPage }) => {
  await loginPage.goto();
});

Given('que el cliente inició sesión como {string}', async ({ loginPage, inventoryPage }, alias: string) => {
  const user = data.user(alias);
  await loginPage.goto();
  await loginPage.login(user.username, user.password);
  await inventoryPage.expectLoaded();
});

When('(que )inicia sesión como {string}', async ({ loginPage }, alias: string) => {
  const user = data.user(alias);
  await loginPage.login(user.username, user.password);
});

When('cierra sesión desde el menú e intenta volver con el botón atrás', async ({ inventoryPage, page }) => {
  await inventoryPage.header.logout();
  await page.goBack();
});

Then('ve el catálogo de productos', async ({ inventoryPage }) => {
  await inventoryPage.expectLoaded();
});

Then('permanece en la página de inicio de sesión', async ({ loginPage, page }) => {
  await expect(loginPage.loginButton).toBeVisible();
  await expect(page).not.toHaveURL(/inventory\.html/);
});
