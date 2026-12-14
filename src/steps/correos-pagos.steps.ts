import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import type { Connectors, Mail } from '../connectors';
import { data } from '../data';
import { bodyOf, buy } from '../support/integracion';
import { money } from '../sut/i18n';
import type { ShopApi } from '../sut/shop-api';
import { Given, Then, When, type IntegrationContext } from './fixtures';
import { clientOf, orderIdOf } from './integracion.steps';

/** Pasos de correos y pagos (SCRUM-73): confirmación, OTP, tarjetas de prueba, reembolsos y webhooks. */
async function confirmationMail(connectors: Connectors, alias: string, orderId: number): Promise<Mail> {
  let found: Mail | undefined;
  await expect
    .poll(async () => {
      found = (await connectors.mail.inbox(data.cliente(alias).email)).find((m) =>
        m.subject.includes(String(orderId)),
      );
      return Boolean(found);
    })
    .toBe(true);
  if (!found) throw new Error('No llegó el correo de confirmación');
  return found;
}

Then(
  'el cliente {string} recibe el correo de confirmación de la orden',
  async ({ connectors, integ }, alias: string) => {
    const id = orderIdOf(integ);
    const mail = await confirmationMail(connectors, alias, id);
    const [order] = await connectors.db.select('orders', { id });
    const client = data.cliente(alias);
    expect(mail.text).toContain(String(id));
    expect(mail.text).toContain(money(Number(order?.total), String(order?.currency), client.locale));
    expect(mail.text).toContain(`${data.integracion().seguimiento}/${String(id)}`);
    integ.values.mail = mail;
  },
);

Then('el correo no contiene el número de la tarjeta', ({ integ }) => {
  const mail = integ.values.mail as Mail;
  for (const card of Object.values(data.integracion().tarjetas))
    expect(JSON.stringify(mail)).not.toContain(card);
});

async function requestOtp(connectors: Connectors, integ: IntegrationContext, shop: ShopApi, alias: string) {
  const email = data.cliente(alias).email;
  await connectors.mail.clear();
  await shop.request('POST', '/auth/otp', { body: { email } });
  const [mail] = await connectors.mail.inbox(email);
  const code = /\b(\d{6})\b/.exec(mail?.text ?? '')?.[1];
  if (!code) throw new Error('No llegó el código de verificación al correo');
  integ.values.otp = code;
}

Given(
  'que {string} pidió un código de verificación hace {int} segundos',
  async ({ shop, connectors, integ, $test }, alias: string, seconds: number) => {
    $test.skip(!shop.service && seconds > 0, 'Avanzar el reloj necesita el servicio en memoria');
    await requestOtp(connectors, integ, shop, alias);
    shop.service?.clock.advance(seconds * 1000);
  },
);

Given('que {string} ya usó su código de verificación', async ({ shop, connectors, integ }, alias: string) => {
  await requestOtp(connectors, integ, shop, alias);
  const res = await shop.request('POST', '/auth/otp/verify', {
    body: { email: data.cliente(alias).email, code: integ.values.otp },
  });
  expect(res.status).toBe(200);
});

When('{string} usa el código de verificación', async ({ shop, integ }, alias: string) => {
  integ.last = await shop.request('POST', '/auth/otp/verify', {
    body: { email: data.cliente(alias).email, code: integ.values.otp },
  });
});

When('administración reembolsa {float} de la orden', async ({ shop, integ }, amount: number) => {
  integ.last = await shop.request('POST', `/orders/${String(orderIdOf(integ))}/refunds`, {
    token: await shop.login('admin'),
    body: { amount },
  });
});

Given(
  'que el cliente tiene una orden pendiente de autenticación 3DS',
  async ({ shop, connectors, integ }) => {
    const purchase = await buy(shop, connectors, {
      token: integ.token ?? '',
      client: clientOf(integ),
      product: 'camiseta',
      quantity: 1,
      card: 'requiere_3ds',
    });
    expect(purchase.res.status).toBe(201);
    integ.orderId = bodyOf<{ id: number }>(purchase.res).id;
    const [order] = await connectors.db.select('orders', { id: integ.orderId });
    integ.values.webhook = {
      eventId: `evt_${randomUUID()}`,
      type: 'payment.succeeded',
      chargeId: order?.charge_id,
    };
  },
);

const sendWebhook = (shop: ShopApi, body: unknown, signature: string) =>
  shop.request('POST', '/webhooks/payments', { body, headers: { 'x-signature': signature } });

When('llega el webhook de pago aprobado con una firma inválida', async ({ shop, integ }) => {
  integ.last = await sendWebhook(shop, integ.values.webhook, 'firma-falsa');
});

Given('que llegó el webhook de pago aprobado con una firma válida', async ({ shop, connectors, integ }) => {
  const res = await sendWebhook(
    shop,
    integ.values.webhook,
    connectors.payments.sign(JSON.stringify(integ.values.webhook)),
  );
  expect(res.status).toBe(200);
});

When('llega otra vez el mismo webhook', async ({ shop, connectors, integ }) => {
  integ.last = await sendWebhook(
    shop,
    integ.values.webhook,
    connectors.payments.sign(JSON.stringify(integ.values.webhook)),
  );
});

Then('el webhook se procesó una sola vez', async ({ connectors, integ }) => {
  const webhook = integ.values.webhook as { eventId: string; chargeId: string };
  expect(bodyOf<{ duplicado: boolean }>(integ.last).duplicado).toBe(true);
  expect(await connectors.db.select('processed_events', { event_id: webhook.eventId })).toHaveLength(1);
  const changes = (await connectors.telemetry.logs()).filter(
    (l) => l.event === 'order.status_changed' && l.chargeId === webhook.chargeId,
  );
  expect(changes).toHaveLength(1);
});
