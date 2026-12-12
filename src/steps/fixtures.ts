import type { APIResponse } from '@playwright/test';
import { test as base, createBdd } from 'playwright-bdd';
import { AuthApi, ProductsApi } from '../api/services';
import { env } from '../config/env';
import { CartPage } from '../pages/CartPage';
import { CheckoutPage } from '../pages/CheckoutPage';
import { InventoryPage } from '../pages/InventoryPage';
import { LoginPage } from '../pages/LoginPage';
import { ProductDetailPage } from '../pages/ProductDetailPage';

/** Estado compartido entre los pasos de un mismo escenario (se crea limpio en cada escenario). */
export interface ScenarioContext {
  products: string[];
  response?: APIResponse;
  request?: { limit?: number; skip?: number; term?: string };
}

interface Fixtures {
  ctx: ScenarioContext;
  loginPage: LoginPage;
  inventoryPage: InventoryPage;
  productPage: ProductDetailPage;
  cartPage: CartPage;
  checkoutPage: CheckoutPage;
  productsApi: ProductsApi;
  authApi: AuthApi;
}

export const test = base.extend<Fixtures>({
  ctx: async ({}, use) => {
    await use({ products: [] });
  },
  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },
  inventoryPage: async ({ page }, use) => {
    await use(new InventoryPage(page));
  },
  productPage: async ({ page }, use) => {
    await use(new ProductDetailPage(page));
  },
  cartPage: async ({ page }, use) => {
    await use(new CartPage(page));
  },
  checkoutPage: async ({ page }, use) => {
    await use(new CheckoutPage(page));
  },
  // Las pruebas de API usan su propio contexto con la URL de la API del ambiente activo
  productsApi: async ({ playwright }, use) => {
    const request = await playwright.request.newContext({ baseURL: env.apiBaseUrl });
    await use(new ProductsApi(request));
    await request.dispose();
  },
  authApi: async ({ playwright }, use) => {
    const request = await playwright.request.newContext({ baseURL: env.apiBaseUrl });
    await use(new AuthApi(request));
    await request.dispose();
  },
});

export const { Given, When, Then } = createBdd(test);
