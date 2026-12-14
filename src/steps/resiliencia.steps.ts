import { expect } from '@playwright/test';
import type { ShopApi } from '../sut/shop-api';
import { buy } from '../support/integracion';
import { Given, Then, When } from './fixtures';
import { clientOf } from './integracion.steps';

/**
 * Pasos de resiliencia (SCRUM-71). Los fallos se inyectan con el conector de fallos: en memoria o con Toxiproxy
 * delante de la dependencia real. Lo que depende del reloj o del outbox del servicio solo corre en memoria.
 */
const memoryService = (shop: ShopApi, skip: (why: string) => void) => {
  if (!shop.service) skip('Necesita el servicio de referencia en memoria (reloj y outbox)');
  return shop.service;
};

Given(
  'que la pasarela de pago no responde a tiempo {int} vez/veces',
  async ({ connectors }, times: number) => {
    await connectors.faults.inject('payments', 'timeout', times);
  },
);

Given(
  'que la pasarela de pago falló {int} veces seguidas',
  async ({ shop, connectors, integ }, times: number) => {
    await connectors.faults.inject('payments', 'error', times);
    for (let i = 0; i < times; i++) {
      const purchase = await buy(shop, connectors, {
        token: integ.token ?? '',
        client: clientOf(integ),
        product: 'camiseta',
        quantity: 1,
        card: 'aprobada',
      });
      expect(purchase.res.status).toBe(503);
    }
  },
);

Given('que pasó el tiempo de enfriamiento del circuito', ({ shop, $test }) => {
  const service = memoryService(shop, (why) => {
    $test.skip(true, why);
  });
  service?.clock.advance(service.settings.breaker.cooldownMs);
});

Then('la pasarela registró un solo cobro para la orden', async ({ connectors, integ }) => {
  const purchase = integ.values.purchase as { idempotencyKey: string };
  const charges = (await connectors.payments.charges()).filter(
    (c) => c.idempotencyKey === purchase.idempotencyKey,
  );
  expect(charges).toHaveLength(1);
});

Given('que el servidor de correo no responde', async ({ connectors }) => {
  await connectors.faults.inject('mail', 'down');
});

Then('hay {int} correo(s) pendiente(s) de reintento', ({ shop, $test }, count: number) => {
  const service = memoryService(shop, (why) => {
    $test.skip(true, why);
  });
  expect(service?.pendingMail).toHaveLength(count);
});

Given(
  'que quedó un correo pendiente porque el servidor de correo no respondía',
  async ({ shop, connectors, integ, $test }) => {
    memoryService(shop, (why) => {
      $test.skip(true, why);
    });
    await connectors.faults.inject('mail', 'down');
    const purchase = await buy(shop, connectors, {
      token: integ.token ?? '',
      client: clientOf(integ),
      product: 'camiseta',
      quantity: 1,
      card: 'aprobada',
    });
    expect(purchase.res.status).toBe(201);
    integ.orderId = (purchase.res.body as { id: number }).id;
    await connectors.faults.clear('mail');
  },
);

When('se reintentan los correos pendientes', async ({ shop }) => {
  await shop.service?.retryPendingMail();
});

Given('que la base de datos no está disponible', async ({ connectors }) => {
  await connectors.faults.inject('db', 'down');
});
