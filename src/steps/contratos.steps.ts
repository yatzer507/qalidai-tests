import { expect } from '@playwright/test';
import { data } from '../data';
import { diffSpecs, hasBreaking, type ContractChange } from '../support/contract-diff';
import {
  applyChange,
  checkInteraction,
  loadConsumerContract,
  loadSpec,
  validateAgainstSpec,
  type ConsumerContract,
  type InteractionResult,
} from '../support/contracts';
import { bodyOf } from '../support/integracion';
import type { ShopApi, RequestOptions } from '../sut/shop-api';
import { Given, Then, When, type IntegrationContext } from './fixtures';

/** Pasos de contratos de API (SCRUM-69): OpenAPI del proveedor, cambios que rompen y contrato del consumidor. */
interface Operation {
  method: string;
  template: string;
  path: (shop: ShopApi, integ: IntegrationContext) => Promise<string> | string;
  options: (integ: IntegrationContext) => RequestOptions;
}

const order = (sku: string, quantity: number) => ({
  lines: [{ sku: data.producto(sku).sku, quantity }],
  card: data.tarjeta('aprobada'),
});
const withToken = (integ: IntegrationContext, body?: unknown): RequestOptions => ({
  ...(integ.token ? { token: integ.token } : {}),
  ...(body === undefined ? {} : { body }),
});

const OPERATIONS: Record<string, Operation> = {
  listar_productos: { method: 'GET', template: '/products', path: () => '/products', options: () => ({}) },
  crear_orden: {
    method: 'POST',
    template: '/orders',
    path: () => '/orders',
    options: (i) => withToken(i, order('camiseta', 1)),
  },
  crear_orden_cantidad_maxima: {
    method: 'POST',
    template: '/orders',
    path: () => '/orders',
    options: (i) => withToken(i, order('taza', data.integracion().reglas.cantidadMaxima)),
  },
  crear_orden_cantidad_cero: {
    method: 'POST',
    template: '/orders',
    path: () => '/orders',
    options: (i) => withToken(i, order('taza', 0)),
  },
  crear_orden_sin_sesion: {
    method: 'POST',
    template: '/orders',
    path: () => '/orders',
    options: () => ({ body: order('taza', 1) }),
  },
  consultar_orden: {
    method: 'GET',
    template: '/orders/{id}',
    path: async (shop, integ) => {
      const created = await shop.request('POST', '/orders', withToken(integ, order('camiseta', 1)));
      return `/orders/${String(bodyOf<{ id: number }>(created).id)}`;
    },
    options: (i) => withToken(i),
  },
  consultar_orden_inexistente: {
    method: 'GET',
    template: '/orders/{id}',
    path: () => '/orders/999999',
    options: (i) => withToken(i),
  },
};

When('llamo a la operación {string} de la tienda', async ({ shop, integ }, alias: string) => {
  const op = OPERATIONS[alias];
  if (!op)
    throw new Error(`Operación desconocida: ${alias}. Opciones: ${Object.keys(OPERATIONS).join(', ')}`);
  integ.last = await shop.request(op.method, await op.path(shop, integ), op.options(integ));
  integ.values.operation = op;
});

Then('la respuesta cumple la especificación OpenAPI de la operación', ({ integ }) => {
  const op = integ.values.operation as Operation;
  if (!integ.last) throw new Error('No hubo respuesta');
  expect(validateAgainstSpec(loadSpec(), op, integ.last)).toEqual([]);
});

Given('que parto de la especificación publicada de la tienda', ({ integ }) => {
  integ.values.spec = loadSpec();
});

When('comparo con una versión que aplica el cambio {string}', ({ integ }, change: string) => {
  const spec = integ.values.spec as Record<string, unknown>;
  integ.values.changes = diffSpecs(spec, applyChange(spec, change));
});

Then('el cambio se marca como cambio que rompe', ({ integ }) => {
  const changes = integ.values.changes as ContractChange[];
  expect(hasBreaking(changes), JSON.stringify(changes, null, 2)).toBe(true);
});

Then('el cambio no rompe el contrato', ({ integ }) => {
  const changes = integ.values.changes as ContractChange[];
  expect(changes.length, 'No se detectó ningún cambio').toBeGreaterThan(0);
  expect(hasBreaking(changes), JSON.stringify(changes, null, 2)).toBe(false);
});

Given('que cargo el contrato del consumidor {string}', ({ integ }, name: string) => {
  integ.values.contract = loadConsumerContract(name);
});

When('verifico cada interacción del contrato contra el proveedor', async ({ shop, integ }) => {
  const contract = integ.values.contract as ConsumerContract;
  const results: InteractionResult[] = [];
  for (const interaction of contract.interactions) {
    const token = interaction.request.as ? await shop.login(interaction.request.as) : undefined;
    const res = await shop.request(interaction.request.method, interaction.request.path, {
      ...(token ? { token } : {}),
      ...(interaction.request.body === undefined ? {} : { body: interaction.request.body }),
    });
    results.push(checkInteraction(interaction, res));
  }
  integ.values.results = results;
});

Then('todas las interacciones del contrato se cumplen', ({ integ }) => {
  const results = integ.values.results as InteractionResult[];
  expect(results.filter((r) => !r.ok)).toEqual([]);
});

Then('el contrato reporta la interacción {string} como fallida', ({ integ }, description: string) => {
  const results = integ.values.results as InteractionResult[];
  const failed = results.filter((r) => !r.ok).map((r) => r.description);
  expect(failed).toEqual([description]);
});
