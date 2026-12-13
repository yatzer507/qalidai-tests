import { expect } from '@playwright/test';
import { data } from '../data';
import { Given, Then, When } from './fixtures';

const cents = (n: number): number => Math.round(n * 100);

Given('que abre el checkout', async ({ inventoryPage, cartPage, checkoutPage }) => {
  await inventoryPage.header.openCart();
  await cartPage.checkout();
  await checkoutPage.expectLoaded();
});

When('completa sus datos como el cliente {string}', async ({ checkoutPage }, alias: string) => {
  await checkoutPage.fillCustomer(data.customer(alias));
});

Given('que completó sus datos como el cliente {string}', async ({ page, checkoutPage }, alias: string) => {
  await checkoutPage.fillCustomer(data.customer(alias));
  await page.waitForURL(/checkout-step-two\.html/);
});

When('finaliza la compra', async ({ checkoutPage, ctx, db }) => {
  const totals = await checkoutPage.getTotals();
  await checkoutPage.finish();
  // Evidencia de persistencia (BD simulada, ver src/support/mocks/db.ts): la orden que el cliente confirmó.
  db.insert('ordenes', {
    productos: ctx.products,
    ...totals,
    estado: 'confirmada',
    fecha: new Date().toISOString(),
  });
});

When('cancela en el resumen de la orden', async ({ page }) => {
  await page.getByTestId('cancel').click();
});

Then('ve el resumen de la orden', async ({ page, checkoutPage }) => {
  await expect(page).toHaveURL(/checkout-step-two\.html/);
  await expect(checkoutPage.finishButton).toBeVisible();
});

Then('no avanza al resumen de la orden', async ({ page }) => {
  await expect(page).toHaveURL(/checkout-step-one\.html/);
});

Then('el subtotal es la suma de los precios de los productos', async ({ checkoutPage }) => {
  const prices = (await checkoutPage.summaryItems.getByTestId('inventory-item-price').allInnerTexts()).map(
    (t) => Number(t.replace(/[^0-9.]/g, '')),
  );
  const { subtotal } = await checkoutPage.getTotals();
  expect(cents(subtotal)).toBe(prices.reduce((sum, p) => sum + cents(p), 0));
});

Then('el impuesto corresponde a la tasa configurada', async ({ checkoutPage }) => {
  const { subtotal, tax } = await checkoutPage.getTotals();
  expect(cents(tax)).toBe(Math.round(cents(subtotal) * data.taxRate()));
});

Then('el total es el subtotal más el impuesto', async ({ checkoutPage }) => {
  const { subtotal, tax, total } = await checkoutPage.getTotals();
  expect(cents(total)).toBe(cents(subtotal) + cents(tax));
});
