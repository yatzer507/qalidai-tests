import { expect } from '@playwright/test';
import type { Connectors } from '../connectors';
import type { ShopApi } from '../sut/shop-api';
import { SECURITY_HEADERS } from '../sut/shop-service';
import { bodyOf, buy, stockOf, userRow } from '../support/integracion';
import { Given, Then, When, type IntegrationContext } from './fixtures';

/**
 * Pasos compartidos de las historias de integración (SCRUM-68..75): sesión, compras y respuestas de la tienda.
 * Corren contra el servicio de referencia en memoria o contra la API real (driver http) sin cambios.
 */
function tokenOf(integ: IntegrationContext, alias?: string): string {
  const token = alias ? integ.tokens[alias] : integ.token;
  if (!token) throw new Error(`Falta iniciar sesión${alias ? ` como "${alias}"` : ''} con un paso "Dado"`);
  return token;
}

export function clientOf(integ: IntegrationContext): string {
  if (!integ.client) throw new Error('Falta un paso "Dado que el cliente ... inició sesión en la tienda"');
  return integ.client;
}

export function orderIdOf(integ: IntegrationContext): number {
  if (integ.orderId === undefined) throw new Error('El escenario no tiene una orden creada');
  return integ.orderId;
}

Given('que el cliente {string} inició sesión en la tienda', async ({ shop, integ }, alias: string) => {
  integ.client = alias;
  integ.token = await shop.login(alias);
  integ.tokens[alias] = integ.token;
});

Given(
  'que el cliente {string} también inició sesión en la tienda',
  async ({ shop, integ }, alias: string) => {
    integ.tokens[alias] = await shop.login(alias);
  },
);

When(
  'el cliente compra {int} unidad(es) de {string} con la tarjeta {string}',
  async ({ shop, connectors, integ }, quantity: number, product: string, card: string) => {
    const purchase = await buy(shop, connectors, {
      token: tokenOf(integ),
      client: clientOf(integ),
      product,
      quantity,
      card,
    });
    integ.last = purchase.res;
    integ.values.purchase = purchase;
    if (purchase.res.status === 201) integ.orderId = bodyOf<{ id: number }>(purchase.res).id;
  },
);

export interface IntegFixtures {
  shop: ShopApi;
  connectors: Connectors;
  integ: IntegrationContext;
}

export async function paidOrder(
  { shop, connectors, integ }: IntegFixtures,
  alias: string,
  quantity = 1,
  product = 'camiseta',
): Promise<number> {
  const token = integ.tokens[alias] ?? (await shop.login(alias));
  integ.tokens[alias] = token;
  const purchase = await buy(shop, connectors, { token, client: alias, product, quantity, card: 'aprobada' });
  expect(purchase.res.status, JSON.stringify(purchase.res.body)).toBe(201);
  const id = bodyOf<{ id: number }>(purchase.res).id;
  integ.orders[alias] = id;
  integ.values.purchase = purchase;
  return id;
}

Given('que el cliente tiene una orden pagada', async ({ shop, connectors, integ }) => {
  integ.orderId = await paidOrder({ shop, connectors, integ }, clientOf(integ));
});

Given(
  'que el cliente {string} tiene una orden pagada',
  async ({ shop, connectors, integ }, alias: string) => {
    await paidOrder({ shop, connectors, integ }, alias);
  },
);

Given(
  'que el cliente tiene una orden pagada de {int} unidades de {string}',
  async ({ shop, connectors, integ }, quantity: number, product: string) => {
    integ.orderId = await paidOrder({ shop, connectors, integ }, clientOf(integ), quantity, product);
  },
);

When('consulto la lista de productos de la tienda', async ({ shop, integ }) => {
  integ.last = await shop.request('GET', '/products');
});

Then('la respuesta de la tienda tiene estado {int}', ({ integ }, status: number) => {
  expect(integ.last?.status, JSON.stringify(integ.last?.body)).toBe(status);
});

Then('la respuesta de la tienda trae el error {string}', ({ integ }, code: string) => {
  expect(bodyOf(integ.last).error).toBe(code);
});

Then('la orden queda en estado {string}', async ({ connectors, integ }, status: string) => {
  const [order] = await connectors.db.select('orders', { id: orderIdOf(integ) });
  expect(order?.status).toBe(status);
});

Then('no quedó ninguna orden nueva del cliente en la base de datos', async ({ connectors, integ }) => {
  const purchase = integ.values.purchase as { ordersBefore: number };
  const user = await userRow(connectors, clientOf(integ));
  expect(await connectors.db.select('orders', { user_id: user.id })).toHaveLength(purchase.ordersBefore);
});

Then('el stock de {string} no cambió', async ({ connectors, integ }, product: string) => {
  const purchase = integ.values.purchase as { stockBefore: Record<string, number> };
  expect(await stockOf(connectors, product)).toBe(purchase.stockBefore[product]);
});

Then('la respuesta trae las cabeceras de seguridad', ({ integ }) => {
  const headers = integ.last?.headers ?? {};
  for (const name of ['content-security-policy', 'strict-transport-security', 'x-content-type-options'])
    expect(headers[name], `Falta la cabecera ${name}`).toBeTruthy();
  expect(headers['x-content-type-options']).toBe(SECURITY_HEADERS['x-content-type-options']);
});

Then('el error no expone trazas internas', ({ integ }) => {
  const body = bodyOf(integ.last);
  expect(Object.keys(body).sort((a, b) => a.localeCompare(b))).toEqual(['error', 'message']);
  const text = JSON.stringify(body);
  for (const leak of [
    /\bat\s+\S+\s+\(/,
    /\.ts:\d+/,
    /node_modules/,
    /stack/i,
    /Error:/,
    /SELECT|INSERT|UPDATE/,
  ])
    expect(text, `El error expone ${String(leak)}`).not.toMatch(leak);
});
