import { expect } from '@playwright/test';
import { data } from '../data';
import { Given, Then, When } from './fixtures';

/** Pasos del detalle de producto (SCRUM-11) y de agregar al carrito desde cualquier origen (feature compartido). */
Given(
  '(que )abre el detalle del producto {string}',
  async ({ inventoryPage, productPage }, alias: string) => {
    const name = data.product(alias);
    await inventoryPage.openProduct(name);
    await productPage.expectProduct(name);
  },
);

When('abre el detalle de un producto inexistente', async ({ productPage }) => {
  await productPage.gotoById(data.catalog().productoInexistenteId);
});

When('vuelve al catálogo', async ({ productPage, inventoryPage }) => {
  await productPage.backToProducts();
  await inventoryPage.expectLoaded();
});

When(
  'agrega el producto {string} al carrito desde el {word}',
  async ({ inventoryPage, productPage, ctx }, alias: string, origin: string) => {
    const name = data.product(alias);
    if (origin === 'detalle') {
      await inventoryPage.openProduct(name);
      await productPage.expectProduct(name);
      await productPage.addToCart();
    } else {
      await inventoryPage.addToCart(name);
    }
    ctx.origin = origin === 'detalle' ? 'detalle' : 'catalogo';
    ctx.products.push(name);
  },
);

Then(
  'el producto {string} figura como agregado',
  async ({ inventoryPage, productPage, ctx }, alias: string) => {
    const name = data.product(alias);
    if (ctx.origin === 'detalle') {
      await expect(productPage.removeButton).toBeVisible();
    } else {
      await expect(inventoryPage.cartButton(name)).toHaveText(/remove/i);
    }
  },
);

Then(
  've el nombre, el precio y la descripción del producto {string}',
  async ({ productPage }, alias: string) => {
    await expect(productPage.name).toHaveText(data.product(alias));
    await expect(productPage.price).toHaveText(/^\$\d+\.\d{2}$/);
    await expect(productPage.description).not.toBeEmpty();
  },
);
