import { expect } from '@playwright/test';
import { data } from '../data';
import { bodyOf, buy } from '../support/integracion';
import type { ShopApi } from '../sut/shop-api';
import { Given, Then, When, type IntegrationContext } from './fixtures';
import { clientOf, orderIdOf } from './integracion.steps';

/**
 * Pasos de seguridad OWASP (SCRUM-70): BOLA/IDOR, BFLA, asignación masiva, inyección, tokens y límite de
 * intentos. Solo contra el servicio de referencia o un ambiente propio autorizado: nunca contra terceros.
 */
const tokenFor = (integ: IntegrationContext, alias: string) => {
  const token = integ.tokens[alias];
  if (!token) throw new Error(`Falta iniciar sesión como "${alias}"`);
  return token;
};

const orderFor = (integ: IntegrationContext, alias: string) => {
  const id = integ.orders[alias];
  if (id === undefined) throw new Error(`"${alias}" no tiene una orden en este escenario`);
  return id;
};

When('{string} consulta la orden de {string}', async ({ shop, integ }, who: string, owner: string) => {
  integ.last = await shop.request('GET', `/orders/${String(orderFor(integ, owner))}`, {
    token: tokenFor(integ, who),
  });
});

When('{string} cancela la orden de {string}', async ({ shop, integ }, who: string, owner: string) => {
  integ.last = await shop.request('POST', `/orders/${String(orderFor(integ, owner))}/cancel`, {
    token: tokenFor(integ, who),
  });
});

Then('la respuesta no revela datos de la orden', ({ integ }) => {
  const body = bodyOf(integ.last);
  for (const field of ['id', 'total', 'userId', 'lines', 'status']) expect(body).not.toHaveProperty(field);
});

Then(
  'la orden de {string} sigue en estado {string}',
  async ({ connectors, integ }, owner: string, status: string) => {
    const [order] = await connectors.db.select('orders', { id: orderFor(integ, owner) });
    expect(order?.status).toBe(status);
  },
);

When('{string} consulta la lista de usuarios de administración', async ({ shop, integ }, who: string) => {
  integ.last = await shop.request('GET', '/admin/users', { token: tokenFor(integ, who) });
});

When(
  'el cliente compra {int} unidades de {string} enviando precio, estado y rol manipulados',
  async ({ shop, connectors, integ }, quantity: number, product: string) => {
    const purchase = await buy(shop, connectors, {
      token: tokenFor(integ, clientOf(integ)),
      client: clientOf(integ),
      product,
      quantity,
      card: 'aprobada',
      extra: { total: 0.01, price: 0.01, status: 'pagada', role: 'admin', userId: 1 },
    });
    integ.last = purchase.res;
    integ.values.expectedTotal = Math.round(data.producto(product).price * quantity * 100) / 100;
    if (purchase.res.status === 201) integ.orderId = bodyOf<{ id: number }>(purchase.res).id;
  },
);

Then(
  'el total de la orden lo calcula el servidor con el precio del catálogo',
  async ({ connectors, integ }) => {
    expect(bodyOf<{ total: number }>(integ.last).total).toBe(integ.values.expectedTotal);
    const [order] = await connectors.db.select('orders', { id: orderIdOf(integ) });
    expect(Number(order?.total)).toBe(integ.values.expectedTotal);
  },
);

When('el cliente compra con la nota {string}', async ({ shop, connectors, integ }, alias: string) => {
  const note = data.entrada(alias);
  const purchase = await buy(shop, connectors, {
    token: tokenFor(integ, clientOf(integ)),
    client: clientOf(integ),
    product: 'camiseta',
    quantity: 1,
    card: 'aprobada',
    extra: { note },
  });
  integ.last = purchase.res;
  integ.values.note = note;
  if (purchase.res.status === 201) integ.orderId = bodyOf<{ id: number }>(purchase.res).id;
});

Then('la nota se guarda tal cual en la base de datos', async ({ connectors, integ }) => {
  const [order] = await connectors.db.select('orders', { id: orderIdOf(integ) });
  expect(order?.note).toBe(integ.values.note);
  expect(await connectors.db.columns('orders'), 'La inyección alteró la tabla').toContain('note');
});

Then('la respuesta devuelve la nota escapada', ({ integ }) => {
  const note = bodyOf<{ note: string }>(integ.last).note;
  expect(note).not.toMatch(/[<>]/);
  if (String(integ.values.note).includes('<')) expect(note).toContain('&lt;');
});

/** Tokens inválidos: se fabrican a partir de uno válido del cliente. */
async function badToken(
  kind: string,
  ctx: { shop: ShopApi; integ: IntegrationContext; skip: (why: string) => void },
): Promise<string> {
  const valid = tokenFor(ctx.integ, clientOf(ctx.integ));
  const [header = '', payload = '', signature = ''] = valid.split('.');
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>;
  switch (kind) {
    case 'alterado':
      return `${header}.${Buffer.from(JSON.stringify({ ...claims, role: 'admin' })).toString('base64url')}.${signature}`;
    case 'sin_firma':
      return `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${payload}.`;
    case 'vencido': {
      if (!ctx.shop.service) ctx.skip('Necesita el reloj del servicio en memoria');
      ctx.shop.service?.clock.advance(16 * 60 * 1000);
      return valid;
    }
    case 'de_la_sesion_cerrada': {
      const res = await ctx.shop.request('POST', '/auth/logout', { token: valid });
      expect(res.status).toBe(204);
      return valid;
    }
    default:
      throw new Error(`Tipo de token desconocido: ${kind}`);
  }
}

Given('que tengo un token {string} del cliente', async ({ shop, integ, $test }, kind: string) => {
  integ.values.badToken = await badToken(kind, {
    shop,
    integ,
    skip: (why) => {
      $test.skip(true, why);
    },
  });
});

When('consulto el perfil con ese token', async ({ shop, integ }) => {
  integ.last = await shop.request('GET', '/users/me', { token: String(integ.values.badToken) });
});

Given(
  'que el cliente {string} falló {int} veces la contraseña en el último minuto',
  async ({ shop }, alias: string, times: number) => {
    for (let i = 0; i < times; i++) {
      const res = await shop.request('POST', '/auth/login', {
        body: { email: data.cliente(alias).email, password: data.entrada('clave_incorrecta') },
      });
      expect(res.status).toBe(401);
    }
  },
);

When(
  '{string} intenta iniciar sesión con una contraseña incorrecta',
  async ({ shop, integ }, alias: string) => {
    integ.last = await shop.request('POST', '/auth/login', {
      body: { email: data.cliente(alias).email, password: data.entrada('clave_incorrecta') },
    });
  },
);

When('envío a la tienda un cuerpo que no es JSON', async ({ shop, integ }) => {
  integ.last = await shop.request('POST', '/orders', { token: integ.token ?? '', body: '{"lines": [' });
});
