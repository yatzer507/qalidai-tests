import { expect } from '@playwright/test';
import type { Connectors, QueueMessage } from '../connectors';
import { data } from '../data';
import { bodyOf } from '../support/integracion';
import { ORDER_TOPIC } from '../sut/shop-service';
import { Given, Then, When, type IntegrationContext } from './fixtures';
import { orderIdOf } from './integracion.steps';

/** Pasos de eventos y colas (SCRUM-72): publicación, idempotencia, DLQ y consistencia eventual. */
async function orderEvent(connectors: Connectors, integ: IntegrationContext): Promise<QueueMessage> {
  const id = orderIdOf(integ);
  const event = (await connectors.queue.published(ORDER_TOPIC)).find((m) => Number(m.payload.orderId) === id);
  if (!event) throw new Error(`No se publicó ningún evento para la orden ${String(id)}`);
  return event;
}

Then(
  'se publicó el evento {string} con el id de la orden, el total y el traceparent',
  async ({ connectors, integ }, type: string) => {
    const event = await orderEvent(connectors, integ);
    const purchase = integ.values.purchase as { traceId: string };
    expect(event.type).toBe(type);
    expect(Number(event.payload.total)).toBe(bodyOf<{ total: number }>(integ.last).total);
    expect(event.headers.traceparent).toContain(purchase.traceId);
  },
);

Given('que el evento de la orden se entregó dos veces', async ({ connectors, integ }) => {
  const event = await orderEvent(connectors, integ);
  integ.values.eventId = event.id;
  await connectors.queue.publish(ORDER_TOPIC, event);
});

When('se procesan los eventos pendientes', async ({ shop }) => {
  await shop.background();
});

Then('la orden se procesó una sola vez', async ({ connectors, integ }) => {
  expect(
    await connectors.db.select('processed_events', { event_id: String(integ.values.eventId) }),
  ).toHaveLength(1);
  const preparing = (await connectors.telemetry.logs()).filter(
    (l) => l.event === 'order.preparing' && Number(l.orderId) === orderIdOf(integ),
  );
  expect(preparing).toHaveLength(1);
});

Given('que hay un mensaje inválido en la cola junto al evento de la orden', async ({ connectors, integ }) => {
  integ.values.invalidId = `evt_invalido_${String(Date.now())}`;
  await connectors.queue.publish(ORDER_TOPIC, {
    id: String(integ.values.invalidId),
    type: 'order.desconocido',
    payload: {},
    headers: {},
  });
});

Then(
  'el mensaje inválido está en la cola de mensajes muertos con {int} intentos',
  async ({ connectors, integ }, attempts: number) => {
    const dead = (await connectors.queue.deadLetters(ORDER_TOPIC)).find(
      (m) => m.id === integ.values.invalidId,
    );
    expect(dead, 'El mensaje inválido no llegó a la cola de mensajes muertos').toBeTruthy();
    expect(dead?.attempts).toBe(attempts);
  },
);

Given(
  'que la base de datos falla {int} veces al procesar el evento',
  async ({ connectors }, times: number) => {
    await connectors.faults.inject('db', 'error', times);
  },
);

Then('la cola de mensajes muertos está vacía', async ({ connectors }) => {
  expect(await connectors.queue.deadLetters(ORDER_TOPIC)).toEqual([]);
});

Then(
  'la orden llega al estado {string} dentro del tiempo límite',
  async ({ connectors, integ }, status: string) => {
    await expect
      .poll(async () => (await connectors.db.select('orders', { id: orderIdOf(integ) }))[0]?.status, {
        timeout: data.integracion().reglas.tiempoMaximoConsistenciaMs,
      })
      .toBe(status);
  },
);
