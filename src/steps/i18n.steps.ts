import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { data } from '../data';
import { bodyOf } from '../support/integracion';
import { Given, Then, When } from './fixtures';
import { clientOf, orderIdOf, paidOrder } from './integracion.steps';

/** Pasos de internacionalización (SCRUM-75): montos, fechas, Unicode, orden alfabético e idioma del correo. */
// \s ya incluye el espacio duro (U+00A0) y el angosto (U+202F) que usa Intl en las fechas.
const normalizeSpaces = (s: string) => s.replace(/\s+/g, ' ').trim();

When('consulto el recibo de la orden', async ({ shop, integ }) => {
  integ.last = await shop.request('GET', `/orders/${String(orderIdOf(integ))}/receipt`, {
    token: integ.token ?? '',
  });
});

Then('el total del recibo es el formato esperado para {string}', ({ integ }, locale: string) => {
  const expected = data.integracion().formatos.montos[locale];
  if (!expected) throw new Error(`No hay monto esperado para ${locale} en integracion.formatos.montos`);
  expect(normalizeSpaces(bodyOf<{ total: string }>(integ.last).total)).toBe(normalizeSpaces(expected));
});

Given(
  'que el cliente tiene una orden pagada en la fecha de prueba',
  async ({ shop, connectors, integ, $test }) => {
    $test.skip(!shop.service, 'Fijar la fecha de la orden necesita el reloj del servicio en memoria');
    shop.service?.clock.set(Date.parse(data.integracion().formatos.fechaOrdenUtc));
    // El token del inicio de sesión se emitió con el reloj anterior: se pide uno nuevo con la fecha fijada.
    const alias = clientOf(integ);
    integ.tokens[alias] = await shop.login(alias, true);
    integ.token = integ.tokens[alias];
    integ.orderId = await paidOrder({ shop, connectors, integ }, clientOf(integ));
  },
);

Then('la fecha del recibo es la esperada para {string}', ({ integ }, alias: string) => {
  const expected = data.integracion().formatos.fechas[alias];
  if (!expected) throw new Error(`No hay fecha esperada para ${alias} en integracion.formatos.fechas`);
  expect(normalizeSpaces(bodyOf<{ createdAt: string }>(integ.last).createdAt)).toBe(
    normalizeSpaces(expected),
  );
});

When('registro un cliente con el nombre {string}', async ({ shop, integ }, alias: string) => {
  const name = data.entrada(alias);
  const email = `i18n-${randomUUID()}@tienda.test`;
  const password = data.cliente('ana').password;
  const res = await shop.request('POST', '/users', { body: { email, name, password } });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  integ.values.registered = { name, email, password };
});

Then('el perfil devuelve el nombre sin alterar', async ({ shop, integ }) => {
  const r = integ.values.registered as { name: string; email: string; password: string };
  const login = await shop.request('POST', '/auth/login', { body: { email: r.email, password: r.password } });
  const token = bodyOf<{ token: string }>(login).token;
  const me = await shop.request('GET', '/users/me', { token });
  expect(bodyOf<{ name: string }>(me).name).toBe(r.name.normalize('NFC'));
});

Then('la base de datos guarda el nombre sin alterar', async ({ connectors, integ }) => {
  const r = integ.values.registered as { name: string; email: string };
  const [user] = await connectors.db.select('users', { email: r.email });
  expect(user?.name).toBe(r.name.normalize('NFC'));
});

When('consulto los productos ordenados por nombre en {string}', async ({ shop, integ }, locale: string) => {
  integ.last = await shop.request('GET', `/products?sort=name&locale=${encodeURIComponent(locale)}`);
});

Then('los productos vienen en el orden alfabético esperado', ({ integ }) => {
  const expected = data.integracion().formatos.ordenAlfabetico;
  const names = bodyOf<{ products: { name: string }[] }>(integ.last)
    .products.map((p) => p.name)
    .filter((n) => expected.includes(n));
  expect(names).toEqual(expected);
});

Then(
  'el correo de confirmación está en {string} y sin textos sin traducir',
  async ({ connectors, integ }, language: string) => {
    const marker = data.integracion().formatos.asuntoCorreo[language];
    if (!marker) throw new Error(`No hay asunto esperado para el idioma ${language}`);
    const id = String(orderIdOf(integ));
    let subject = '';
    let body = '';
    await expect
      .poll(async () => {
        const mail = (await connectors.mail.inbox(data.cliente(clientOf(integ)).email)).find((m) =>
          m.subject.includes(id),
        );
        subject = mail?.subject ?? '';
        body = mail?.text ?? '';
        return Boolean(mail);
      })
      .toBe(true);
    expect(subject).toContain(marker);
    expect(`${subject}\n${body}`).not.toMatch(/[{}]|\b(subject|greeting|tracking)\b/);
  },
);
