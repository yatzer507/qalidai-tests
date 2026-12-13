import { expect, type APIResponse } from '@playwright/test';
import { CartListSchema, CartSchema, CreatedCartSchema } from '../api/schemas';
import { data } from '../data';
import { pick } from '../data/loader';
import { cartInconsistencies, firstUserWithoutCarts } from '../support/carts';
import { Given, Then, When } from './fixtures';

/** Pasos de la API de carritos (SCRUM-40). Los ids y carritos salen de data/<ambiente>/api.json (alias). */
const carts = () => data.api().carritos;

function response(ctx: { response?: APIResponse }): APIResponse {
  if (!ctx.response) throw new Error('El escenario no hizo ninguna petición antes de validar la respuesta');
  return ctx.response;
}

Given('que elijo un usuario con carritos', async ({ cartsApi, ctx }) => {
  const list = CartListSchema.parse(await (await cartsApi.list({ limit: 1 })).json());
  const first = list.carts.at(0);
  if (!first) throw new Error('La API no tiene carritos para elegir un usuario');
  ctx.request = { userId: first.userId };
});

Given('que elijo un usuario sin carritos', async ({ cartsApi, ctx, $test }) => {
  const total = CartListSchema.parse(await (await cartsApi.list({ limit: 1 })).json()).total;
  const all = CartListSchema.parse(await (await cartsApi.list({ limit: total })).json());
  const userId = firstUserWithoutCarts(
    all.carts.map((c) => c.userId),
    await cartsApi.userTotal(),
  );
  // Caso de borde que depende de los datos del ambiente: si todos los usuarios tienen carrito
  // (DummyJSON: 208 usuarios, 208 carritos) se omite con el motivo, no se da por fallido.
  $test.skip(userId === undefined, 'Sin datos en este ambiente: todos los usuarios tienen carritos');
  ctx.request = { userId };
});

Given('que preparo el carrito nuevo {string}', ({ ctx }, alias: string) => {
  ctx.request = pick(carts().nuevos, alias, 'api.carritos.nuevos');
});

When('consulto la lista de carritos', async ({ cartsApi, ctx }) => {
  ctx.response = await cartsApi.list();
});

When('consulto el carrito {string}', async ({ cartsApi, ctx }, alias: string) => {
  ctx.response = await cartsApi.byId(pick(carts().ids, alias, 'api.carritos.ids'));
});

When('consulto los carritos del usuario', async ({ cartsApi, ctx }) => {
  const userId = ctx.request?.userId;
  if (userId === undefined) throw new Error('Falta elegir el usuario con un paso "Dado"');
  ctx.response = await cartsApi.byUser(userId);
});

When('creo el carrito', async ({ cartsApi, ctx }) => {
  ctx.response = await cartsApi.add(ctx.request);
});

Then('la respuesta es un error del cliente', ({ ctx }) => {
  const status = response(ctx).status();
  expect(status).toBeGreaterThanOrEqual(400);
  expect(status).toBeLessThan(500);
});

Then('la lista cumple el contrato de carritos', async ({ ctx }) => {
  const body = CartListSchema.parse(await response(ctx).json());
  expect(body.carts.length).toBeGreaterThan(0);
  for (const cart of body.carts) expect(cart.products).toHaveLength(cart.totalProducts);
});

Then('los totales del carrito son consistentes', async ({ ctx }) => {
  const body: unknown = await response(ctx).json();
  // GET y POST nombran distinto el descuento por producto (ver CreatedCartSchema); los totales se validan igual.
  const cart = response(ctx).status() === 201 ? CreatedCartSchema.parse(body) : CartSchema.parse(body);
  expect(cartInconsistencies(cart, carts().toleranciaTotales)).toEqual([]);
});

Then('todos los carritos son del usuario elegido', async ({ ctx }) => {
  const body = CartListSchema.parse(await response(ctx).json());
  expect(body.carts.length).toBeGreaterThan(0);
  for (const cart of body.carts) expect(cart.userId).toBe(ctx.request?.userId);
});

Then('la lista de carritos está vacía', async ({ ctx }) => {
  const body = CartListSchema.parse(await response(ctx).json());
  expect(body.carts).toEqual([]);
  expect(body.total).toBe(0);
});

Then('el carrito creado conserva los productos pedidos', async ({ ctx }) => {
  const cart = CreatedCartSchema.parse(await response(ctx).json());
  const asked = ctx.request?.products ?? [];
  expect(cart.userId).toBe(ctx.request?.userId);
  expect(cart.products.map((p) => ({ id: p.id, quantity: p.quantity }))).toEqual(asked);
});
