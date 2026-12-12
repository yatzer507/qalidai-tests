import { expect } from '@playwright/test';
import { data } from '../data';
import { Given, Then, When } from './fixtures';

/** "mochila, luz_bicicleta" -> nombres reales según data/<ambiente>/products.json */
function productNames(list: string): string[] {
  return list
    .split(',')
    .map((alias) => alias.trim())
    .filter(Boolean)
    .map((alias) => data.product(alias));
}

Given('que agregó los productos {string} al carrito', async ({ inventoryPage, ctx }, list: string) => {
  for (const name of productNames(list)) {
    await inventoryPage.addToCart(name);
    ctx.products.push(name);
  }
  await inventoryPage.expectCartCount(ctx.products.length);
});

When('agrega el producto {string} al carrito', async ({ inventoryPage, ctx }, alias: string) => {
  const name = data.product(alias);
  await inventoryPage.addToCart(name);
  ctx.products.push(name);
});

When('quita el producto {string} desde el carrito', async ({ cartPage, ctx }, alias: string) => {
  const name = data.product(alias);
  await cartPage.remove(name);
  ctx.products = ctx.products.filter((p) => p !== name);
});

When('quita el producto {string} desde el catálogo', async ({ inventoryPage, ctx }, alias: string) => {
  const name = data.product(alias);
  await inventoryPage.removeFromCart(name);
  ctx.products = ctx.products.filter((p) => p !== name);
});

When('(que )abre el carrito', async ({ inventoryPage, cartPage }) => {
  await inventoryPage.header.openCart();
  await cartPage.expectLoaded();
});

When(
  'pasa por el detalle del producto {string} y luego abre el carrito',
  async ({ inventoryPage, productPage, cartPage }, alias: string) => {
    const name = data.product(alias);
    await inventoryPage.openProduct(name);
    await productPage.expectProduct(name);
    await productPage.backButton.click();
    await inventoryPage.expectLoaded();
    await inventoryPage.header.openCart();
    await cartPage.expectLoaded();
  },
);

Then('el contador del carrito muestra {int}', async ({ inventoryPage }, count: number) => {
  await inventoryPage.expectCartCount(count);
});

Then('no se muestra el contador del carrito', async ({ inventoryPage }) => {
  await expect(inventoryPage.cartBadge).toBeHidden();
});

Then(
  'el botón del producto {string} cambia a {string}',
  async ({ inventoryPage }, alias: string, label: string) => {
    const card = inventoryPage.items.filter({ hasText: data.product(alias) });
    await expect(card.getByRole('button')).toHaveText(label);
  },
);

Then('el carrito contiene solo los productos {string}', async ({ cartPage }, list: string) => {
  await cartPage.expectItems(productNames(list));
});

Then('cada producto del carrito muestra nombre, cantidad y precio', async ({ cartPage, ctx }) => {
  await cartPage.expectItems(ctx.products);
  for (const name of ctx.products) {
    const row = cartPage.items.filter({ hasText: name });
    await expect(row.getByTestId('inventory-item-name')).toHaveText(name);
    await expect(row.getByTestId('item-quantity')).toHaveText('1');
    await expect(row.getByTestId('inventory-item-price')).toHaveText(/^\$\d+\.\d{2}$/);
  }
});
