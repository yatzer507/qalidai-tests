import { expect, type APIResponse } from '@playwright/test';
import { AuthUserSchema, LoginResponseSchema } from '../api/schemas';
import { data } from '../data';
import { pick } from '../data/loader';
import { Given, Then, When } from './fixtures';

/** Pasos de seguridad de autenticación (SCRUM-58). Tokens y mensajes salen de data/<ambiente>/api.json. */
const seguridad = () => data.api().seguridad;

function response(ctx: { response?: APIResponse }): APIResponse {
  if (!ctx.response) throw new Error('El escenario no hizo ninguna petición antes de validar la respuesta');
  return ctx.response;
}

Given('que inicié sesión en la API como {string}', async ({ authApi, ctx }, alias: string) => {
  const user = pick(data.api().auth, alias, 'api.auth');
  const login = LoginResponseSchema.parse(await (await authApi.login(user.username, user.password)).json());
  authApi.setToken(login.accessToken);
  ctx.apiUser = login.username;
});

When('consulto el usuario actual de la API sin token', async ({ authApi, ctx }) => {
  ctx.response = await authApi.me();
});

When(
  'consulto el usuario actual de la API con el token {string}',
  async ({ authApi, ctx }, alias: string) => {
    authApi.setToken(pick(seguridad().tokens, alias, 'api.seguridad.tokens'));
    ctx.response = await authApi.me();
  },
);

When('consulto el usuario actual de la API con mi token', async ({ authApi, ctx }) => {
  ctx.response = await authApi.me();
});

When('abre el catálogo directamente sin iniciar sesión', async ({ inventoryPage }) => {
  await inventoryPage.goto();
});

Then(
  'el error de autenticación dice {string}',
  async ({ ctx }, alias: 'sinToken' | 'credencialesInvalidas') => {
    const body = (await response(ctx).json()) as { message?: string };
    expect(body.message).toBe(seguridad().mensajes[alias]);
  },
);

Then('la respuesta no trae datos de usuario', async ({ ctx }) => {
  const body = (await response(ctx).json()) as Record<string, unknown>;
  for (const campo of ['id', 'username', 'email', 'password']) expect(body).not.toHaveProperty(campo);
});

Then('el usuario actual es el que inició sesión', async ({ ctx }) => {
  const me = AuthUserSchema.parse(await response(ctx).json());
  expect(me.username).toBe(ctx.apiUser);
});
