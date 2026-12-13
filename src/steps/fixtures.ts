import type { APIResponse } from '@playwright/test';
import { test as base, createBdd } from 'playwright-bdd';
import { AuthApi, CartsApi, ProductsApi } from '../api/services';
import { env } from '../config/env';
import { CartPage } from '../pages/CartPage';
import { CheckoutPage } from '../pages/CheckoutPage';
import { InventoryPage } from '../pages/InventoryPage';
import { LoginPage } from '../pages/LoginPage';
import { ProductDetailPage } from '../pages/ProductDetailPage';
import { EvidenceLog } from '../support/evidence';
import { MockDatabase } from '../support/mocks/db';
import { MockS3 } from '../support/mocks/s3';

/** Estado compartido entre los pasos de un mismo escenario (se crea limpio en cada escenario). */
export interface ScenarioContext {
  products: string[];
  /** Desde dónde se agregó el último producto (feature compartido de carrito). */
  origin?: 'catalogo' | 'detalle';
  /** Productos del catálogo antes de una acción (para verificar que no se pierde ninguno). */
  catalog?: string[];
  response?: APIResponse;
  /** Usuario con el que se inició sesión en la API (SCRUM-58). */
  apiUser?: string;
  request?: {
    limit?: number;
    skip?: number;
    term?: string;
    userId?: number;
    products?: { id: number; quantity: number }[];
  };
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
  cartsApi: CartsApi;
  /** Base de datos simulada: los pasos registran lo persistido y queda como evidencia (bd.json). */
  db: MockDatabase;
  /** Evidencia automática de cada caso (consola, red, API, BD y copia en S3 simulado). */
  evidence: EvidenceLog;
}

export const test = base.extend<Fixtures>({
  // Solo en las pruebas que usan navegador: consola, errores de la página y red van a la evidencia del caso.
  page: async ({ page, evidence }, use) => {
    page.on('console', (msg) => {
      if (msg.type() === 'error' || msg.type() === 'warning') evidence.addConsole(msg.type(), msg.text());
    });
    page.on('pageerror', (error) => {
      evidence.addConsole('pageerror', error.message);
    });
    page.on('requestfailed', (request) => {
      evidence.addNetwork(`FALLÓ ${request.method()} ${request.url()} ${request.failure()?.errorText ?? ''}`);
    });
    page.on('response', (response) => {
      if (response.status() >= 400)
        evidence.addNetwork(`${String(response.status())} ${response.request().method()} ${response.url()}`);
    });
    await use(page);
  },
  ctx: async ({}, use) => {
    await use({ products: [] });
  },
  db: async ({}, use) => {
    await use(new MockDatabase());
  },
  evidence: [
    async ({ db }, use, testInfo) => {
      const log = new EvidenceLog();
      await use(log);
      await log.attachTo(testInfo);
      if (!db.isEmpty())
        await testInfo.attach('bd.json', {
          body: JSON.stringify(db.snapshot(), null, 2),
          contentType: 'application/json',
        });
      if (process.env.EVIDENCE_S3 === 'mock') {
        const s3 = new MockS3('qalidai-evidencias');
        const prefix = `${env.name}/${testInfo.titlePath
          .slice(1)
          .join('/')
          .replace(/[^\w/-]+/g, '_')}/${testInfo.project.name}`;
        const uris = testInfo.attachments
          .filter((a) => a.body)
          .map((a) => s3.putObject(`${prefix}/${a.name}`, a.body ?? ''));
        await testInfo.attach('s3-evidencias.json', {
          body: JSON.stringify(uris, null, 2),
          contentType: 'application/json',
        });
      }
    },
    { auto: true },
  ],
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
  productsApi: async ({ playwright, evidence }, use) => {
    const request = await playwright.request.newContext({ baseURL: env.apiBaseUrl });
    await use(
      new ProductsApi(request, (e) => {
        evidence.addApi(e);
      }),
    );
    await request.dispose();
  },
  authApi: async ({ playwright, evidence }, use) => {
    const request = await playwright.request.newContext({ baseURL: env.apiBaseUrl });
    await use(
      new AuthApi(request, (e) => {
        evidence.addApi(e);
      }),
    );
    await request.dispose();
  },
  cartsApi: async ({ playwright, evidence }, use) => {
    const request = await playwright.request.newContext({ baseURL: env.apiBaseUrl });
    await use(
      new CartsApi(request, (e) => {
        evidence.addApi(e);
      }),
    );
    await request.dispose();
  },
});

export const { Given, When, Then } = createBdd(test);
