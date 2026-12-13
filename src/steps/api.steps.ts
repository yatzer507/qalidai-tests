import { expect, type APIResponse } from '@playwright/test';
import { z } from 'zod';
import { LoginResponseSchema, ProductListSchema } from '../api/schemas';
import { data } from '../data';
import { pick } from '../data/loader';
import { Then, When } from './fixtures';

When('consulto la lista de productos', async ({ productsApi, ctx }) => {
  ctx.response = await productsApi.list();
});

When('consulto la página de productos {string}', async ({ productsApi, ctx }, alias: string) => {
  const page = pick(data.api().productos.paginas, alias, 'api.productos.paginas');
  ctx.request = page;
  ctx.response = await productsApi.list(page);
});

When('busco productos con el término {string}', async ({ productsApi, ctx }, alias: string) => {
  const term = pick(data.api().productos.busquedas, alias, 'api.productos.busquedas');
  ctx.request = { term };
  ctx.response = await productsApi.search(term);
});

When('consulto un producto que no existe', async ({ productsApi, ctx }) => {
  ctx.response = await productsApi.byId(data.api().productos.idInexistente);
});

When('inicio sesión en la API como {string}', async ({ authApi, ctx }, alias: string) => {
  const user = pick(data.api().auth, alias, 'api.auth');
  ctx.response = await authApi.login(user.username, user.password);
});

function response(ctx: { response?: APIResponse }): APIResponse {
  if (!ctx.response) throw new Error('El escenario no hizo ninguna petición antes de validar la respuesta');
  return ctx.response;
}

Then('la respuesta tiene estado {int}', ({ ctx }, status: number) => {
  expect(response(ctx).status()).toBe(status);
});

Then('la lista cumple el contrato de productos', async ({ ctx }) => {
  const body = ProductListSchema.parse(await response(ctx).json());
  expect(body.products.length).toBeGreaterThan(0);
  for (const product of body.products) expect(product.price).toBeGreaterThan(0);
});

Then('la paginación coincide con lo solicitado', async ({ ctx }) => {
  const body = ProductListSchema.parse(await response(ctx).json());
  const limit = ctx.request?.limit ?? 0;
  // Valor límite: fuera de rango la API devuelve una lista vacía (nunca un tamaño negativo).
  const expected = Math.max(0, Math.min(limit, body.total - body.skip));
  expect(body.skip).toBe(ctx.request?.skip);
  expect(body.products).toHaveLength(expected);
  // El campo limit refleja lo pedido o, en la última página, lo devuelto.
  expect([limit, expected]).toContain(body.limit);
});

Then('todos los resultados contienen el término buscado', async ({ ctx }) => {
  const term = (ctx.request?.term ?? '').toLowerCase();
  const body = ProductListSchema.parse(await response(ctx).json());
  expect(body.products.length).toBeGreaterThan(0);
  for (const p of body.products) {
    expect(`${p.title} ${p.description} ${p.category} ${p.tags.join(' ')}`.toLowerCase()).toContain(term);
  }
});

Then('la respuesta trae un mensaje de error', async ({ ctx }) => {
  const body = z.object({ message: z.string().min(1) }).parse(await response(ctx).json());
  expect(body.message).toBeTruthy();
});

Then('recibo un token de acceso', async ({ ctx }) => {
  const body = LoginResponseSchema.parse(await response(ctx).json());
  expect(body.accessToken.length).toBeGreaterThan(10);
});
